import { supabaseAdmin } from "@/lib/supabase-server";
import {
  createPixCharge,
  decidePixTransition,
  fetchPixCharge,
  mercadoPagoConfig,
  pixExternalReference,
  PIX_EXPIRY_MINUTES,
  type PixCharge,
} from "@/lib/mercado-pago";

export interface PublicPayment {
  status: string;
  amount_cents: number;
  qr_code: string | null;
  qr_code_base64: string | null;
  expires_at: string | null;
  paid_at: string | null;
}

export function publicPayment(row: any): PublicPayment | null {
  if (!row) return null;
  return {
    status: row.status,
    amount_cents: row.amount_cents,
    qr_code: row.status === "pending" ? row.qr_code : null,
    qr_code_base64: row.status === "pending" ? row.qr_code_base64 : null,
    expires_at: row.expires_at,
    paid_at: row.paid_at,
  };
}

export async function latestPayment(orderId: string) {
  const { data, error } = await supabaseAdmin
    .from("payments")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function applyCharge(order: any, payment: any, charge: PixCharge) {
  const decision = decidePixTransition({ order, charge });
  if (decision.action === "paid") {
    const { data, error } = await supabaseAdmin.rpc("mark_pix_order_paid", {
      p_order_id: order.id,
      p_payment_id: payment.id,
      p_external_id: charge.externalId,
      p_provider_status: charge.status,
    });
    if (error) throw error;
    return data;
  }
  if (decision.action === "expired" || decision.action === "cancelled") {
    const { data, error } = await supabaseAdmin.rpc("expire_pix_order", {
      p_order_id: order.id,
      p_reason: decision.action,
    });
    if (error) throw error;
    return data;
  }
  if (decision.action === "refunded") {
    // Estorno confirmado pelo MP: fecha pedido/pagamento e restaura
    // estoque/cupom se não entregue (RPC idempotente).
    const { data, error } = await supabaseAdmin.rpc("mark_pix_order_refunded", {
      p_order_id: order.id,
      p_payment_id: payment.id,
      p_provider_status: charge.status,
    });
    if (error) throw error;
    return data;
  }
  await supabaseAdmin
    .from("payments")
    .update({
      external_id: payment.external_id || charge.externalId || null,
      provider_status: charge.status,
      qr_code: payment.qr_code || charge.qrCode,
      qr_code_base64: payment.qr_code_base64 || charge.qrCodeBase64,
      expires_at: payment.expires_at || charge.expiresAt,
      audit: {
        ...(payment.audit || {}),
        ...(decision.action === "ignore"
          ? {
              ignored_reason: decision.reason,
              // Órfã/duplicada paga: dinheiro entrou sem pedido vivo.
              // Nunca some em silêncio — fica marcada p/ estorno.
              ...(["pagamento_orfao", "pagamento_duplicado"].includes(decision.reason)
                ? {
                    refund_required: true,
                    refund_required_at: new Date().toISOString(),
                    refund_reason: decision.reason,
                  }
                : {}),
            }
          : {}),
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", payment.id);
  return { changed: false, decision: decision.action };
}

/** Espera curta pelo QR da cobrança pending vencedora do claim. */
async function waitForPendingQr(orderId: string) {
  for (let i = 0; i < 10; i++) {
    const payment = await latestPayment(orderId).catch(() => null);
    if (!payment || payment.status !== "pending" || payment.qr_code) {
      return payment;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return latestPayment(orderId).catch(() => null);
}

/** Cria ou reaproveita a cobrança Pix ativa do pedido (idempotente). */
export async function ensurePixPayment(order: any): Promise<any> {
  const config = mercadoPagoConfig(); // fail-closed antes de qualquer escrita
  if (order.payment_method !== "pix" || order.source_channel !== "own") {
    const error: any = new Error("Pix online só está disponível no canal próprio");
    error.status = 409;
    throw error;
  }
  if (order.payment_status === "paid") return latestPayment(order.id);
  if (["expired", "cancelled", "refunded"].includes(order.payment_status) || order.status === "cancelled") {
    const error: any = new Error("Pedido expirado. Faça um novo pedido.");
    error.status = 409;
    throw error;
  }

  const existing = await latestPayment(order.id);
  if (existing?.status === "pending") {
    if (existing.expires_at && new Date(existing.expires_at).getTime() <= Date.now()) {
      await expireOrder(order.id, "expired");
      const error: any = new Error("Pix expirado. Faça um novo pedido.");
      error.status = 409;
      throw error;
    }
    if (existing.qr_code) return existing;
    // Claim em andamento (outra requisição criando a cobrança):
    // NUNCA cria uma segunda — espera o QR do vencedor.
    const winner = await waitForPendingQr(order.id);
    if (winner?.qr_code) return winner;
    if (winner?.status === "paid") return winner;
    const error: any = new Error("Pix sendo gerado. Tente novamente em instantes.");
    error.status = 409;
    throw error;
  }

  const attempt = existing ? Number(existing.attempt || 1) + 1 : 1;
  const amountCents = Math.round(Number(order.total) * 100);
  const expiresAt = order.payment_expires_at
    ? new Date(order.payment_expires_at)
    : new Date(Date.now() + PIX_EXPIRY_MINUTES * 60_000);
  if (expiresAt.getTime() <= Date.now()) {
    await expireOrder(order.id, "expired");
    const error: any = new Error("Pix expirado. Faça um novo pedido.");
    error.status = 409;
    throw error;
  }

  const externalReference = pixExternalReference(order.id, attempt);
  const { data: payment, error: insertError } = await supabaseAdmin
    .from("payments")
    .insert({
      order_id: order.id,
      attempt,
      amount_cents: amountCents,
      external_reference: externalReference,
      idempotency_key: externalReference,
      expires_at: expiresAt.toISOString(),
    })
    .select()
    .single();
  if (insertError) {
    // Corrida entre dois cliques: o índice único (pending por pedido
    // / order+attempt / external_reference) elege um vencedor; o
    // perdedor espera o QR dele em vez de cobrar de novo.
    const winner = await waitForPendingQr(order.id);
    if (winner?.qr_code || winner?.status === "paid") return winner;
    throw insertError;
  }

  try {
    const charge = await createPixCharge({
      config,
      orderId: order.id,
      attempt,
      amountCents,
      payerEmail: order.customer_email,
      expiresAt,
    });
    const decision = decidePixTransition({ order, charge });
    if (decision.action === "ignore") {
      throw Object.assign(new Error("Cobrança Pix divergente"), { status: 502 });
    }
    const { data: updated, error } = await supabaseAdmin
      .from("payments")
      .update({
        external_id: charge.externalId,
        provider_status: charge.status,
        qr_code: charge.qrCode,
        qr_code_base64: charge.qrCodeBase64,
        expires_at: charge.expiresAt || expiresAt.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", payment.id)
      .select()
      .single();
    if (error) throw error;
    if (decision.action === "paid") {
      await applyCharge(order, updated, charge);
      return latestPayment(order.id);
    }
    return updated;
  } catch (error: any) {
    await supabaseAdmin
      .from("payments")
      .update({
        status: "failed",
        audit: {
          ...(payment.audit || {}),
          mp_error: error?.mpBody
            ? { status: error.mpStatus ?? null, ...error.mpBody }
            : { message: error?.message || "erro desconhecido" },
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", payment.id);
    // Sem QR válido, o pedido não fica preso nem cai para pagamento
    // na entrega: expira e restaura estoque/cupom uma única vez.
    await expireOrder(order.id, "cancelled").catch(() => null);
    throw error;
  }
}

export async function expireOrder(orderId: string, reason = "expired") {
  const { data, error } = await supabaseAdmin.rpc("expire_pix_order", {
    p_order_id: orderId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

/** Reconciliação: rede de segurança se o webhook se perder. */
export async function reconcilePixPayment(order: any, force = false) {
  if (!order || order.payment_method !== "pix" || order.payment_status !== "pending") {
    return null;
  }
  if (
    order.payment_expires_at &&
    new Date(order.payment_expires_at).getTime() <= Date.now()
  ) {
    // Antes de expirar, confirma no MP se pagou no limite do prazo.
    const payment = await latestPayment(order.id).catch(() => null);
    if (payment?.external_id) {
      try {
        const charge = await fetchPixCharge({
          config: mercadoPagoConfig(),
          externalId: payment.external_id,
        });
        const result = await applyCharge(order, payment, charge);
        if (result?.order?.payment_status === "paid") return latestPayment(order.id);
      } catch {
        // Se o MP não responde, não expira por chute: tenta de novo depois.
        return payment;
      }
    }
    await expireOrder(order.id, "expired");
    return latestPayment(order.id);
  }

  const last = order.last_payment_reconcile_at
    ? new Date(order.last_payment_reconcile_at).getTime()
    : 0;
  if (!force && Date.now() - last < 15_000) return latestPayment(order.id);

  const payment = await latestPayment(order.id);
  if (!payment?.external_id || payment.status !== "pending") return payment;

  await supabaseAdmin
    .from("orders")
    .update({ last_payment_reconcile_at: new Date().toISOString() })
    .eq("id", order.id);
  const charge = await fetchPixCharge({
    config: mercadoPagoConfig(),
    externalId: payment.external_id,
  });
  await applyCharge(order, payment, charge);
  return latestPayment(order.id);
}

export async function handleMercadoPagoOrder(externalId: string) {
  const config = mercadoPagoConfig();
  const charge = await fetchPixCharge({ config, externalId });
  let payment: any = null;
  const byExternal = await supabaseAdmin
    .from("payments")
    .select("*")
    .eq("external_id", charge.externalId)
    .maybeSingle();
  payment = byExternal.data;
  if (!payment && charge.externalReference) {
    const byReference = await supabaseAdmin
      .from("payments")
      .select("*")
      .eq("external_reference", charge.externalReference)
      .maybeSingle();
    payment = byReference.data;
  }
  if (!payment) return { ignored: true, reason: "payment_not_found" };

  const { data: order, error } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("id", payment.order_id)
    .single();
  if (error || !order) return { ignored: true, reason: "order_not_found" };
  return applyCharge(order, payment, charge);
}

/**
 * Cancela restaurando estoque/cupom uma única vez (RPC
 * cancel_order_restore). Pedido pago NÃO cancela aqui: retorna
 * { refund_required: true } p/ o fluxo de estorno registrado.
 */
export async function cancelOrderRestore(orderId: string, reason = "cancelled") {
  const { data, error } = await supabaseAdmin.rpc("cancel_order_restore", {
    p_order_id: orderId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

/** TTL de pedido não-Pix pendente (dinheiro/cartão sem aceite). */
export const NON_PIX_PENDING_TTL_MINUTES = 120;
