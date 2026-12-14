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
}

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
  return typeof phone === "string" ? phone.replace(/\D/g, "") : "";
}

/**
 * Retorna o desconto em centavos ou lança CouponError com mensagem
 * amigável. `usesByPhone` = resgates já registrados para este telefone.
 */
export function couponDiscountCents(params: {
  coupon: CouponRow | null;
  subtotalCents: number;
  usesByPhone: number;
  /** Telefone de quem está usando (dígitos), p/ cupom vinculado. */
  phone?: string;
  now?: Date;
}): number {
  const { coupon, subtotalCents, usesByPhone } = params;
  const now = params.now ?? new Date();

  if (!coupon || coupon.active === false) {
    throw new CouponError("Cupom inválido");
  }
  if (coupon.bound_phone) {
    const phone = normalizePhone(params.phone);
    if (!phone) {
      throw new CouponError("Informe seu telefone para usar este cupom");
    }
    if (phone !== normalizePhone(coupon.bound_phone)) {
      throw new CouponError("Este cupom é pessoal e não vale para este telefone");
    }
  }
  if (coupon.starts_at && new Date(coupon.starts_at) > now) {
    throw new CouponError("Este cupom ainda não está valendo");
  }
  if (coupon.expires_at && new Date(coupon.expires_at) < now) {
    throw new CouponError("Este cupom expirou");
  }
  const minCents = Math.round(Number(coupon.min_subtotal || 0) * 100);
  if (subtotalCents < minCents) {
    throw new CouponError(
      `Este cupom vale para pedidos a partir de R$ ${(minCents / 100).toFixed(2).replace(".", ",")}`
    );
  }
  if (
    coupon.max_uses_per_phone !== null &&
    coupon.max_uses_per_phone !== undefined &&
    usesByPhone >= coupon.max_uses_per_phone
  ) {
    throw new CouponError("Você já usou este cupom o número máximo de vezes");
  }

  let discountCents: number;
  if (coupon.discount_type === "percent") {
    const rate = Math.min(100, Math.max(0, Number(coupon.discount_value) || 0));
    discountCents = Math.round(subtotalCents * (rate / 100));
  } else {
    discountCents = Math.round(Number(coupon.discount_value || 0) * 100);
  }
  // Desconto nunca passa do subtotal.
  return Math.max(0, Math.min(discountCents, subtotalCents));
}
