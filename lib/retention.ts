// Retenção — regras puras (avaliação, cupom de recompra, ETA, nota).
// Sem acesso a banco/rede: testável isolado. O servidor aplica.

export const REVIEW_TAGS = [
  "comida-boa",
  "rapido",
  "bem-embalado",
  "atendimento",
  "preco-justo",
  "demorou",
  "veio-frio",
  "faltou-item",
] as const;

export class RetentionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function validateReview(input: {
  rating: unknown;
  tags?: unknown;
  comment?: unknown;
}): { rating: number; tags: string[]; comment: string | null } {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new RetentionError("Nota inválida: escolha de 1 a 5");
  }
  const rawTags = Array.isArray(input.tags) ? input.tags : [];
  const tags = [...new Set(rawTags.filter(
    (t): t is string =>
      typeof t === "string" && (REVIEW_TAGS as readonly string[]).includes(t)
  ))].slice(0, 5);
  const comment =
    typeof input.comment === "string" && input.comment.trim()
      ? input.comment.trim().slice(0, 500)
      : null;
  return { rating, tags, comment };
}

/** Média honesta: sem avaliações reais, null (nada inventado na vitrine). */
export function reviewSummary(ratings: number[]): {
  average: number | null;
  count: number;
} {
  const valid = ratings.filter((r) => Number.isFinite(r) && r >= 1 && r <= 5);
  if (valid.length === 0) return { average: null, count: 0 };
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  return { average: Math.round(avg * 10) / 10, count: valid.length };
}

export interface RepurchaseConfig {
  enabled: boolean;
  discountType: "percent" | "fixed";
  discountValue: number;
  validDays: number;
}

export function normalizeRepurchaseConfig(raw: any): RepurchaseConfig | null {
  if (!raw || raw.repurchase_enabled !== true) return null;
  const discountType = raw.repurchase_type === "fixed" ? "fixed" : "percent";
  const discountValue = Number(raw.repurchase_value);
  if (!Number.isFinite(discountValue) || discountValue <= 0) return null;
  if (discountType === "percent" && discountValue > 100) return null;
  const validDaysRaw = Number(raw.repurchase_valid_days);
  const validDays =
    Number.isInteger(validDaysRaw) && validDaysRaw > 0
      ? Math.min(validDaysRaw, 365)
      : 30;
  return { enabled: true, discountType, discountValue, validDays };
}

/**
 * Código único e legível: VOLTA-XXXXXXXXXX (10 chars, ~49 bits).
 * Aleatoriedade criptográfica (crypto.getRandomValues, sem viés de
 * módulo via rejection sampling) — Math.random era enumerável.
 * Sufixo injetável só p/ teste.
 */
export function repurchaseCouponCode(randomPart?: string): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let suffix = (randomPart || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (suffix.length < 10) {
    suffix = "";
    const limit = 256 - (256 % alphabet.length);
    while (suffix.length < 10) {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      for (const byte of bytes) {
        if (byte >= limit) continue;
        suffix += alphabet[byte % alphabet.length];
        if (suffix.length === 10) break;
      }
    }
  }
  return `VOLTA-${suffix.slice(0, 10)}`;
}

export function repurchaseExpiry(validDays: number, now = new Date()): string {
  return new Date(now.getTime() + validDays * 24 * 60 * 60 * 1000).toISOString();
}

/** ETA só com faixa cadastrada pela loja; senão null (não inventa tempo). */
export function etaLabel(
  etaMin: unknown,
  etaMax: unknown
): string | null {
  const min = Number(etaMin);
  const max = Number(etaMax);
  const okMin = Number.isInteger(min) && min > 0 && min <= 600;
  const okMax = Number.isInteger(max) && max > 0 && max <= 600;
  if (okMin && okMax && max >= min) {
    return min === max ? `${min} min` : `${min}–${max} min`;
  }
  if (okMax) return `até ${max} min`;
  if (okMin) return `a partir de ${min} min`;
  return null;
}
