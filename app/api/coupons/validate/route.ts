import { NextRequest, NextResponse } from "next/server";
import { priceOrder, PricingError } from "@/lib/order-pricing";
import { CouponError } from "@/lib/coupons";
import { resolveCouponDiscount } from "@/lib/coupon-server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { enforceRateLimit } from "@/lib/api-guard";
import { readJsonBody, BodyTooLargeError } from "@/lib/rate-limit";

// Valida cupom no servidor a partir dos itens (ids/quantidades).
// Retorna só o desconto calculado — nunca a regra completa do cupom.
export async function POST(request: NextRequest) {
  try {
    const limited = await enforceRateLimit(request, "coupons:validate");
    if (limited) return limited;
    const body = await readJsonBody(request);
    const { code, phone, items } = body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Adicione itens à sacola antes de aplicar o cupom" },
        { status: 400 }
      );
    }
    const productIds = [
      ...new Set(
        items.map((i: any) => i?.product_id).filter((v: any) => typeof v === "string")
      ),
    ];
    const { data: products, error } = await supabaseAdmin
      .from("products")
      .select("id, name, price, available, track_stock, stock_quantity")
      .in("id", productIds);
    if (error) {
      return NextResponse.json({ error: "Erro ao validar cupom" }, { status: 500 });
    }
    const optionValueIds = [
      ...new Set(
        items.flatMap((i: any) =>
          (Array.isArray(i?.options) ? i.options : [])
            .map((o: any) => o?.option_value_id)
            .filter((v: any) => typeof v === "string")
        )
      ),
    ];
    let optionValues: any[] = [];
    if (optionValueIds.length > 0) {
      const { data } = await supabaseAdmin
        .from("product_option_values")
        .select("id, option_id, name, price_modifier, available, product_options!inner(product_id, name)")
        .in("id", optionValueIds);
      optionValues = (data || []).map((v: any) => ({
        ...v,
        product_id: v.product_options?.product_id,
        option_name: v.product_options?.name ?? null,
      }));
    }

    const { data: channelPrices } = await supabaseAdmin
      .from("product_channel_prices")
      .select("product_id, channel, price, available")
      .eq("channel", "own")
      .in("product_id", productIds);
    const priced = priceOrder({
      items,
      products: products || [],
      optionValues,
      deliveryType: "pickup",
      paymentMethod: "cash",
      channel: "own",
      channelPrices: channelPrices || [],
    });
    const subtotalCents = Math.round(priced.subtotal * 100);
    const { coupon, discountCents } = await resolveCouponDiscount({
      code,
      phone,
      subtotalCents,
    });
    return NextResponse.json({
      success: true,
      code: coupon.code,
      discount: discountCents / 100,
      subtotal: priced.subtotal,
    });
  } catch (e) {
    if (e instanceof BodyTooLargeError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    if (e instanceof CouponError || e instanceof PricingError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("Erro ao validar cupom:", e);
    return NextResponse.json({ error: "Erro ao validar cupom" }, { status: 500 });
  }
}
