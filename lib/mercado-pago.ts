import { createHmac, timingSafeEqual } from "crypto";

// Mercado Pago Pix (Orders API) — canal próprio do Versiory Eats.
// Fail-closed: sem configuração completa e coerente, Pix online NÃO
// abre e NUNCA degrada silenciosamente para pagamento na entrega.

export const PIX_EXPIRY_MINUTES = 30;

export interface MercadoPagoConfig {
  accessToken: string;
  webhookSecret: string;
  env: "production" | "test";
}

export class PaymentConfigError extends Error {
  status = 503;
  constructor(message = "Pix online indisponível no momento") {
    super(message);
  }
}

export function mercadoPagoConfig(
  env: Record<string, string | undefined> = process.env
): MercadoPagoConfig {
  const accessToken = (env.MP_ACCESS_TOKEN || "").trim();
  const webhookSecret = (env.MP_WEBHOOK_SECRET || "").trim();
  const mpEnv = (env.MP_ENV || "").trim().toLowerCase();
  const enabled = (env.MP_PIX_ENABLED || "").trim().toLowerCase();

  if (enabled !== "true" || !accessToken || !webhookSecret) {
    throw new PaymentConfigError();
  }
  if (mpEnv !== "production" && mpEnv !== "test") {
    throw new PaymentConfigError();
  }
  // Token de teste em produção (e vice-versa) é configuração incoerente.
  const looksTest = accessToken.startsWith("TEST-");
  if ((mpEnv === "production" && looksTest) || (mpEnv === "test" && !looksTest)) {
    throw new PaymentConfigError();
  }
  return { accessToken, webhookSecret, env: mpEnv };
}

export function pixExternalReference(orderId: string, attempt = 1): string {
  // Orders API: external_reference só aceita letras, números, "-" e "_"
  // (máx. 64). ":" era recusado com 400 em toda criação Pix.
  return `eats_${orderId}_${attempt}`;
}

export function parsePixExternalReference(ref: unknown): {
  orderId: string;
  attempt: number;
} | null {
  if (typeof ref !== "string") return null;
  const match = /^eats_([0-9a-f-]{36})_(\d+)$/i.exec(ref.trim());
  if (!match) return null;
  return { orderId: match[1], attempt: Number(match[2]) };
}

export interface PixCharge {
  externalId: string;
  externalReference: string;
  status: string;
  amountCents: number;
  currency: string;
  qrCode: string | null;
  qrCodeBase64: string | null;
  expiresAt: string | null;
  rawStatusDetail: string | null;
}

function cents(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

/** Normaliza a resposta da Orders API sem confiar em campos do cliente. */
export function normalizePixOrder(payload: any): PixCharge {
  const payment = payload?.transactions?.payments?.[0] || {};
  const method = payment.payment_method || {};
  const amount = payment.amount ?? payload?.total_amount;
  return {
    externalId: String(payload?.id || ""),
    externalReference: String(payload?.external_reference || ""),
    status: String(payload?.status || payment.status || ""),
    amountCents: cents(amount),
    currency: String(payload?.currency_id || payment.currency_id || "BRL"),
    qrCode: method.qr_code || null,
    qrCodeBase64: method.qr_code_base64 || null,
    expiresAt:
      method.date_of_expiration || payment.date_of_expiration || payload?.date_of_expiration || null,
    rawStatusDetail: payment.status_detail || payload?.status_detail || null,
  };
}

export type PixDecision =
  | { action: "paid" }
  | { action: "expired" }
  | { action: "cancelled" }
  | { action: "refunded" }
  | { action: "pending" }
  | { action: "ignore"; reason: string };

/**
 * Única decisão de transição do Pix. Só marca pago com status
 * processado/aprovado E referência, valor e moeda conferindo.
 * Estados terminais do pedido nunca são ressuscitados.
 */
export function decidePixTransition(params: {
  order: {
    id: string;
    status: string;
    payment_status?: string | null;
    total: number;
  };
  charge: PixCharge;
}): PixDecision {
  const { order, charge } = params;
  const ref = parsePixExternalReference(charge.externalReference);
  if (!ref || ref.orderId !== order.id) {
    return { action: "ignore", reason: "external_reference_divergente" };
  }
  if (charge.currency !== "BRL") {
    return { action: "ignore", reason: "moeda_divergente" };
  }
  if (!Number.isFinite(charge.amountCents) || Math.abs(charge.amountCents - cents(order.total)) > 1) {
    return { action: "ignore", reason: "valor_divergente" };
  }
  const status = charge.status.toLowerCase();
  const chargePaid = ["processed", "approved", "paid"].includes(status);
  const chargeRefunded = ["refunded", "charged_back"].includes(status);

  if (order.payment_status === "paid") {
    // Estorno confirmado pelo provedor em pedido pago: fecha o ciclo.
    if (chargeRefunded) return { action: "refunded" };
    // Segunda cobrança paga no mesmo pedido (órfã/duplicada): não
    // ressuscita nem ignora em silêncio — estorno a registrar.
    if (chargePaid) return { action: "ignore", reason: "pagamento_duplicado" };
    return { action: "ignore", reason: "pedido_terminal" };
  }
  if (order.status === "delivered") {
    if (chargeRefunded) return { action: "refunded" };
    return { action: "ignore", reason: "pedido_terminal" };
  }
  if (["cancelled", "refunded", "expired"].includes(order.payment_status || "") || order.status === "cancelled") {
    // Pagamento tardio/órfão em pedido cancelado/expirado não
    // ressuscita: marca refund_required p/ estorno registrado.
    if (chargePaid) return { action: "ignore", reason: "pagamento_orfao" };
    if (chargeRefunded) return { action: "refunded" };
    return { action: "ignore", reason: "pedido_cancelado" };
  }

  if (chargePaid) return { action: "paid" };
  if (status === "expired") return { action: "expired" };
  if (chargeRefunded) return { action: "refunded" };
  if (["cancelled", "canceled", "rejected"].includes(status)) {
    return { action: "cancelled" };
  }
  return { action: "pending" };
}

/** Assinatura x-signature do webhook MP (manifest id;request-id;ts). */
export function verifyMercadoPagoSignature(params: {
  secret: string;
  dataId: string;
  requestId: string | null;
  signatureHeader: string | null;
  nowMs?: number;
  toleranceMs?: number;
}): boolean {
  const { secret, requestId, signatureHeader } = params;
  if (!secret || !params.dataId || !signatureHeader) return false;
  const parts = Object.fromEntries(
    signatureHeader.split(",").map((part) => {
      const [k, ...rest] = part.trim().split("=");
      return [k, rest.join("=")];
    })
  );
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !/^[a-f0-9]+$/i.test(v1)) return false;

  const tsNumber = Number(ts);
  if (Number.isFinite(tsNumber)) {
    const tsMs = tsNumber < 10_000_000_000 ? tsNumber * 1000 : tsNumber;
    const tolerance = params.toleranceMs ?? 10 * 60 * 1000;
    if (Math.abs((params.nowMs ?? Date.now()) - tsMs) > tolerance) return false;
  }

  // O MP assina o data.id em minúsculas quando ele tem letras maiúsculas.
  const manifest =
    `id:${params.dataId.toLowerCase()};` +
    (requestId ? `request-id:${requestId};` : "") +
    `ts:${ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(v1, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function mpFetch(
  config: MercadoPagoConfig,
  path: string,
  init: RequestInit & { idempotencyKey?: string } = {}
): Promise<any> {
  const response = await fetch(`https://api.mercadopago.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      "Content-Type": "application/json",
      ...(init.idempotencyKey ? { "X-Idempotency-Key": init.idempotencyKey } : {}),
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error: any = new Error("Mercado Pago recusou a operação");
    error.status = response.status >= 500 ? 502 : 422;
    error.mpStatus = response.status;
    // Preserva o diagnóstico do MP (sem segredos) p/ audit/log.
    error.mpBody = {
      code: payload?.code ?? payload?.error ?? null,
      message: payload?.message ?? null,
      cause: Array.isArray(payload?.cause)
        ? payload.cause.map((c: any) => ({
            code: c?.code ?? null,
            description: c?.description ?? null,
          }))
        : null,
      request_id:
        response.headers.get("x-request-id") || payload?.request_id || null,
      // Corpo cru truncado: code/message nem sempre vêm nos campos
      // esperados e sem isso a recusa vira caixa-preta.
      raw: payload ? JSON.stringify(payload).slice(0, 1000) : null,
    };
    throw error;
  }
  return payload;
}

export async function createPixCharge(params: {
  config: MercadoPagoConfig;
  orderId: string;
  attempt: number;
  amountCents: number;
  payerEmail?: string | null;
  expiresAt: Date;
}): Promise<PixCharge> {
  const externalReference = pixExternalReference(params.orderId, params.attempt);
  const payload = await mpFetch(params.config, "/v1/orders", {
    method: "POST",
    idempotencyKey: externalReference,
    body: JSON.stringify({
      type: "online",
      processing_mode: "automatic",
      total_amount: (params.amountCents / 100).toFixed(2),
      external_reference: externalReference,
      description: `Versiory Eats pedido ${params.orderId.slice(0, 8)}`,
      // expiration_time é campo da order (duração ISO8601), não do pagamento.
      expiration_time: `PT${PIX_EXPIRY_MINUTES}M`,
      payer: params.payerEmail
        ? { email: params.payerEmail, entity_type: "individual" }
        : undefined,
      transactions: {
        payments: [
          {
            amount: (params.amountCents / 100).toFixed(2),
            payment_method: {
              id: "pix",
              type: "bank_transfer",
            },
          },
        ],
      },
    }),
  });
  const charge = normalizePixOrder(payload);
  if (!charge.externalId || !charge.qrCode) {
    const error: any = new Error("Pix não retornou QR Code");
    error.status = 502;
    throw error;
  }
  return charge;
}

export async function fetchPixCharge(params: {
  config: MercadoPagoConfig;
  externalId: string;
}): Promise<PixCharge> {
  const payload = await mpFetch(
    params.config,
    `/v1/orders/${encodeURIComponent(params.externalId)}`
  );
  return normalizePixOrder(payload);
}
