import { supabaseAdmin } from "@/lib/supabase-server";
import {
  couponDiscountCents,
  normalizeCouponCode,
  normalizePhone,
  CouponError,
  COUPON_INVALID_MESSAGE,
  type CouponRow,
} from "@/lib/coupons";

// Acesso servidor (service-role) a cupons/configurações de promoção.
// Se as tabelas ainda não existirem (migration CONVERSAO_V1 pendente),
// degrada: sem frete grátis e cupom indisponível — pedido normal segue.

export async function fetchFreeShippingMinCents(): Promise<number | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from("store_promotion_settings")
      .select("free_shipping_min")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data || data.free_shipping_min === null) return null;
    const cents = Math.round(Number(data.free_shipping_min) * 100);
    return cents > 0 ? cents : null;
  } catch {
    return null;
  }
}

export async function resolveCouponDiscount(params: {
  code: unknown;
  phone: unknown;
  subtotalCents: number;
}): Promise<{ coupon: CouponRow; discountCents: number; phone: string }> {
  const code = normalizeCouponCode(params.code);
  const phone = normalizePhone(params.phone);
  if (!code) throw new CouponError(COUPON_INVALID_MESSAGE, 409);

  const { data, error } = await supabaseAdmin
    .from("coupons")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  if (error) {
    // Tabela ausente/erro de leitura: não vaza detalhe, cupom não aplica.
    throw new CouponError("Cupom indisponível no momento", 503);
  }

  let usesByPhone = 0;
  let usesGlobal = 0;
  if (data && data.max_uses !== null && data.max_uses !== undefined) {
    const { count } = await supabaseAdmin
      .from("coupon_redemptions")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", data.id)
      .is("restored_at", null);
    usesGlobal = count || 0;
  }
  if (data && data.max_uses_per_phone !== null && phone) {
    // Resgate restaurado por Pix expirado/cancelado não queima o cupom.
    let query = supabaseAdmin
      .from("coupon_redemptions")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", data.id)
      .eq("phone", phone)
      .is("restored_at", null);
    let { count, error: countError } = await query;
    if (countError) {
      ({ count } = await supabaseAdmin
        .from("coupon_redemptions")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", data.id)
        .eq("phone", phone));
    }
    usesByPhone = count || 0;
  }
  if (!phone) {
    // Cupom sempre vinculado a um telefone válido (anti-oráculo:
    // mesma mensagem de cupom inexistente).
    throw new CouponError(COUPON_INVALID_MESSAGE, 409);
  }

  const discountCents = couponDiscountCents({
    coupon: (data as CouponRow) || null,
    subtotalCents: params.subtotalCents,
    usesByPhone,
    usesGlobal,
    phone,
  });
  return { coupon: data as CouponRow, discountCents, phone };
}

export async function registerCouponRedemption(params: {
  couponId: string;
  phone: string;
  orderId: string;
}) {
  try {
    await supabaseAdmin.from("coupon_redemptions").insert({
      coupon_id: params.couponId,
      phone: params.phone,
      order_id: params.orderId,
    });
  } catch {
    // Não bloquear o pedido já criado por falha no registro.
  }
}
