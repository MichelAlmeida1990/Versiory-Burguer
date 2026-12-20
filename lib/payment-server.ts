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
        ...(decision.action === "ignore" ? { ignored_reason: decision.reason } : {}),
      },
      updated_at: new Date().toISOString(),
    })
    .eq("id", payment.id);
  return { changed: false, decision: decision.action };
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
  if (existing?.status === "pending" && existing.qr_code) {
    if (existing.expires_at && new Date(existing.expires_at).getTime() <= Date.now()) {
      await expireOrder(order.id, "expired");
      const error: any = new Error("Pix expirado. Faça um novo pedido.");
      error.status = 409;
      throw error;
    }
    return existing;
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
    // Corrida entre dois cliques: reaproveita a tentativa vencedora.
    const winner = await latestPayment(order.id);
    if (winner?.status === "pending") return winner;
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
