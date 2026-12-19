import { supabaseAdmin } from "@/lib/supabase-server";
import { normalizePhone } from "@/lib/coupons";
import {
  normalizeRepurchaseConfig,
  repurchaseCouponCode,
  repurchaseExpiry,
  reviewSummary,
  validateReview,
  RetentionError,
} from "@/lib/retention";

// Acesso servidor (service-role) da retenção. Tudo degrada se a
// migration RETENCAO_V1 ainda não foi aplicada: sem cupom de
// recompra, sem avaliação, nota null — o resto do site segue.

export interface RetentionSettings {
  whatsappNumber: string | null;
  etaMinMinutes: number | null;
  etaMaxMinutes: number | null;
}

export async function fetchRetentionSettings(): Promise<RetentionSettings> {
  const empty: RetentionSettings = {
    whatsappNumber: null,
    etaMinMinutes: null,
    etaMaxMinutes: null,
  };
  try {
    const { data, error } = await supabaseAdmin
      .from("store_promotion_settings")
      .select("whatsapp_number, eta_min_minutes, eta_max_minutes")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return empty;
    return {
      whatsappNumber: data.whatsapp_number || null,
      etaMinMinutes: data.eta_min_minutes ?? null,
      etaMaxMinutes: data.eta_max_minutes ?? null,
    };
  } catch {
    return empty;
  }
}

export interface RepurchaseCoupon {
  code: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  expiresAt: string | null;
}

/**
 * Gera (uma vez) o cupom de recompra de um pedido entregue, vinculado
 * ao telefone do cliente. Idempotente via orders.repurchase_coupon_code.
 * Retorna null se desligado, sem telefone ou migration pendente.
 */
export async function ensureRepurchaseCoupon(order: {
  id: string;
  status: string;
  customer_phone?: string | null;
  repurchase_coupon_code?: string | null;
}): Promise<RepurchaseCoupon | null> {
  try {
    if (order.status !== "delivered") return null;
    const phone = normalizePhone(order.customer_phone);
    if (!phone) return null;

    if (order.repurchase_coupon_code) {
      const { data } = await supabaseAdmin
        .from("coupons")
        .select("code, discount_type, discount_value, expires_at, active")
        .eq("code", order.repurchase_coupon_code)
        .maybeSingle();
      if (!data || data.active === false) return null;
      if (data.expires_at && new Date(data.expires_at).getTime() <= Date.now()) return null;
      return {
        code: data.code,
        discountType: data.discount_type,
        discountValue: Number(data.discount_value),
        expiresAt: data.expires_at,
      };
    }

    const { data: settings, error: settingsError } = await supabaseAdmin
      .from("store_promotion_settings")
      .select(
        "repurchase_enabled, repurchase_type, repurchase_value, repurchase_valid_days"
      )
      .eq("id", 1)
      .maybeSingle();
    if (settingsError) return null;
    const config = normalizeRepurchaseConfig(settings);
    if (!config) return null;

    const expiresAt = repurchaseExpiry(config.validDays);
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = repurchaseCouponCode();
      const { error } = await supabaseAdmin.from("coupons").insert({
        code,
        discount_type: config.discountType,
        discount_value: config.discountValue,
        min_subtotal: 0,
        max_uses_per_phone: 1,
        bound_phone: phone,
        expires_at: expiresAt,
        active: true,
      });
      if (error) {
        if (/duplicate|unique/i.test(error.message || "")) continue;
        return null; // migration pendente etc.: degrada
      }
      const { data: claimed, error: claimError } = await supabaseAdmin
        .from("orders")
        .update({ repurchase_coupon_code: code })
        .eq("id", order.id)
        .is("repurchase_coupon_code", null)
        .select("id")
        .maybeSingle();
      if (claimError || !claimed) {
        await supabaseAdmin.from("coupons").update({ active: false }).eq("code", code);
        const { data: winner } = await supabaseAdmin
          .from("orders")
          .select("repurchase_coupon_code")
          .eq("id", order.id)
          .maybeSingle();
        if (winner?.repurchase_coupon_code) {
          return ensureRepurchaseCoupon({
            ...order,
            repurchase_coupon_code: winner.repurchase_coupon_code,
          });
        }
        return null;
      }
      return {
        code,
        discountType: config.discountType,
        discountValue: config.discountValue,
        expiresAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchOrderReview(orderId: string) {
  try {
    const { data, error } = await supabaseAdmin
      .from("order_reviews")
      .select("rating, tags, comment, created_at")
      .eq("order_id", orderId)
      .maybeSingle();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

/** Avaliação 1 por pedido, só entregue e com o token do pedido. */
export async function createOrderReview(params: {
  orderId: string;
  token: unknown;
  rating: unknown;
  tags?: unknown;
  comment?: unknown;
}) {
  const token = typeof params.token === "string" ? params.token : "";
  if (!token) throw new RetentionError("Unauthorized", 401);
  const { rating, tags, comment } = validateReview(params);

  const { data: order, error } = await supabaseAdmin
    .from("orders")
    .select("id, status")
    .eq("id", params.orderId)
    .eq("access_token", token)
    .maybeSingle();
  if (error || !order) throw new RetentionError("Pedido não encontrado", 404);
  if (order.status !== "delivered") {
    throw new RetentionError("Avalie depois que o pedido for entregue");
  }

  const { data: review, error: insertError } = await supabaseAdmin
    .from("order_reviews")
    .insert({ order_id: order.id, rating, tags, comment })
    .select("rating, tags, comment, created_at")
    .single();
  if (insertError) {
    if (/duplicate|unique/i.test(insertError.message || "")) {
      throw new RetentionError("Este pedido já foi avaliado", 409);
    }
    throw new RetentionError("Avaliação indisponível no momento", 503);
  }
  return review;
}

/** Nota média da loja (agregada; comentários não são públicos). */
export async function fetchStoreRating(): Promise<{
  average: number | null;
  count: number;
}> {
  try {
    const { data, error } = await supabaseAdmin
      .from("order_reviews")
      .select("rating")
      .limit(1000);
    if (error || !data) return { average: null, count: 0 };
    return reviewSummary(data.map((r: any) => Number(r.rating)));
  } catch {
    return { average: null, count: 0 };
  }
}
