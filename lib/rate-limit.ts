// Rate limit + teto de body dos endpoints públicos (Lote C P1 API).
// Regras puras/testáveis aqui; o contador distribuído (Postgres via
// RPC hit_api_rate_limit) e o fallback em memória ficam em api-guard.

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMITS: Record<string, RateLimitRule> = {
  // Criar pedido baixa estoque: teto baixo por IP.
  "orders:create": { limit: 10, windowSeconds: 600 },
  "orders:read": { limit: 60, windowSeconds: 60 },
  // Enumeração de cupom / oráculo.
  "coupons:validate": { limit: 10, windowSeconds: 60 },
  // Reconcile Pix batendo no Mercado Pago.
  "orders:pix": { limit: 20, windowSeconds: 60 },
  "orders:review": { limit: 5, windowSeconds: 60 },
  "products:popular": { limit: 60, windowSeconds: 60 },
  "store:rating": { limit: 60, windowSeconds: 60 },
  // Webhook já exige assinatura; teto só contra flood.
  "webhooks:mercadopago": { limit: 120, windowSeconds: 60 },
};

export const MAX_BODY_BYTES = 64 * 1024; // pedidos (50 itens + opções)
export const MAX_SMALL_BODY_BYTES = 16 * 1024;

/** Janela fixa em memória (fallback; por instância). */
export class MemoryRateLimiter {
  private buckets = new Map<string, { windowStart: number; count: number }>();

  hit(key: string, rule: RateLimitRule, nowMs = Date.now()): boolean {
    const windowMs = rule.windowSeconds * 1000;
    const windowStart = Math.floor(nowMs / windowMs) * windowMs;
    const bucketKey = `${key}:${windowStart}`;
    const bucket = this.buckets.get(bucketKey) || { windowStart, count: 0 };
    bucket.count += 1;
    this.buckets.set(bucketKey, bucket);
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets) {
        if (v.windowStart < windowStart) this.buckets.delete(k);
      }
    }
    return bucket.count <= rule.limit;
  }
}

/** IP do cliente atrás do proxy da Vercel (primeiro hop confiável). */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0]?.trim();
  return first || headers.get("x-real-ip") || "unknown";
}

export class BodyTooLargeError extends Error {
  status = 413;
  constructor() {
    super("Requisição grande demais");
  }
}

/** Lê JSON com teto de bytes ANTES de parsear/consultar o banco. */
export async function readJsonBody(
  request: Request,
  maxBytes = MAX_BODY_BYTES
): Promise<any> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new BodyTooLargeError();
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new BodyTooLargeError();
  }
  if (!text.trim()) return {};
  return JSON.parse(text);
}
