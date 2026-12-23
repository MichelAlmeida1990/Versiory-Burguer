// Cupons com regra — validação e desconto SEMPRE no servidor.
// O front só manda o código; percentual/fixo, validade, mínimo e limite
// por telefone são conferidos aqui a partir da linha do banco (coupons),
// lida via service-role. A tabela não tem leitura pública (RLS), então
// ninguém lista os códigos pelo cliente.

export interface CouponRow {
  id: string;
  code: string;
  discount_type: "percent" | "fixed";
  discount_value: number; // percent: 0-100 | fixed: reais
  min_subtotal: number | null; // reais
  max_uses_per_phone: number | null;
  starts_at: string | null;
  expires_at: string | null;
  active: boolean | null;
  /** Cupom de recompra: só este telefone (dígitos) pode usar. */
  bound_phone?: string | null;
  /** Teto global de resgates (todos os telefones); null = sem teto. */
  max_uses?: number | null;
  /** Teto do desconto em reais; null = sem teto. */
  max_discount?: number | null;
}

/**
 * Mensagem única anti-oráculo: código inexistente, inativo, fora da
 * janela, vinculado a outro telefone ou esgotado respondem igual —
 * ninguém enumera cupom nem descobre a regra pela mensagem.
 */
export const COUPON_INVALID_MESSAGE = "Cupom inválido ou indisponível";

export class CouponError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function normalizeCouponCode(code: unknown): string {
  return typeof code === "string" ? code.trim().toUpperCase().slice(0, 40) : "";
}

export function normalizePhone(phone: unknown): string {
  let digits = typeof phone === "string" ? phone.replace(/\D/g, "") : "";
  if (digits.length >= 12 && digits.startsWith("55")) digits = digits.slice(2);
  return digits;
}

/**
 * Retorna o desconto em centavos ou lança CouponError com mensagem
 * amigável. `usesByPhone` = resgates já registrados para este telefone.
 */
export function couponDiscountCents(params: {
  coupon: CouponRow | null;
  subtotalCents: number;
  usesByPhone: number;
  /** Resgates globais (não restaurados) p/ o teto max_uses. */
  usesGlobal?: number;
  /** Telefone de quem está usando (dígitos), p/ cupom vinculado. */
  phone?: string;
  now?: Date;
}): number {
  const { coupon, subtotalCents, usesByPhone } = params;
  const now = params.now ?? new Date();

  const invalid = () => new CouponError(COUPON_INVALID_MESSAGE, 409);
  if (!coupon || coupon.active === false) throw invalid();
  // Vínculo: cupom sempre exige telefone válido de quem usa; cupom
  // pessoal (bound_phone) só vale para aquele telefone.
  const phone = normalizePhone(params.phone);
  if (!phone) throw invalid();
  if (coupon.bound_phone && phone !== normalizePhone(coupon.bound_phone)) {
    throw invalid();
  }
  if (coupon.starts_at && new Date(coupon.starts_at) > now) throw invalid();
  if (coupon.expires_at && new Date(coupon.expires_at) < now) throw invalid();
  const minCents = Math.round(Number(coupon.min_subtotal || 0) * 100);
  if (subtotalCents < minCents) throw invalid();
  if (
    coupon.max_uses_per_phone !== null &&
    coupon.max_uses_per_phone !== undefined &&
    usesByPhone >= coupon.max_uses_per_phone
  ) {
    throw invalid();
  }
  if (
    coupon.max_uses !== null &&
    coupon.max_uses !== undefined &&
    (params.usesGlobal ?? 0) >= coupon.max_uses
  ) {
    throw invalid();
  }

  let discountCents: number;
  if (coupon.discount_type === "percent") {
    const rate = Math.min(100, Math.max(0, Number(coupon.discount_value) || 0));
    discountCents = Math.round(subtotalCents * (rate / 100));
  } else {
    discountCents = Math.round(Number(coupon.discount_value || 0) * 100);
  }
  // Teto max_discount (reais) e nunca acima do subtotal.
  const capCents =
    coupon.max_discount === null || coupon.max_discount === undefined
      ? subtotalCents
      : Math.min(subtotalCents, Math.round(Number(coupon.max_discount) * 100));
  return Math.max(0, Math.min(discountCents, capCents));
}
