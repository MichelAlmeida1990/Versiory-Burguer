export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { priceOrder, PricingError } from "@/lib/order-pricing";
import { supabaseAdmin } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin-auth";
import { logDbError } from "@/lib/db-error";
import { CouponError } from "@/lib/coupons";
import {
  fetchFreeShippingMinCents,
  resolveCouponDiscount,
} from "@/lib/coupon-server";
import { mercadoPagoConfig, PaymentConfigError, PIX_EXPIRY_MINUTES } from "@/lib/mercado-pago";
import {
  ensurePixPayment,
  latestPayment,
  publicPayment,
  reconcilePixPayment,
} from "@/lib/payment-server";
import {
  ensureRepurchaseCoupon,
  fetchOrderReview,
  fetchRetentionSettings,
} from "@/lib/retention-server";

// Enriquece o pedido p/ acompanhamento: WhatsApp da loja, ETA
// cadastrado, avaliação existente e cupom de recompra (se entregue).
async function enrichOrder(order: any) {
  let current = order;
  let payment = null;
  if (current.payment_method === "pix" && current.payment_status === "pending") {
    payment = await reconcilePixPayment(current).catch(() => null);
    const { data } = await supabaseAdmin.from("orders").select("*").eq("id", current.id).maybeSingle();
    if (data) current = { ...current, ...data };
  }
  if (!payment && current.payment_method === "pix") {
    payment = await latestPayment(current.id).catch(() => null);
  }
  const [settings, review, repurchaseCoupon] = await Promise.all([
    fetchRetentionSettings(),
    fetchOrderReview(current.id),
    ensureRepurchaseCoupon(current),
  ]);
  return {
    ...current,
    payment: publicPayment(payment),
    store_whatsapp: settings.whatsappNumber,
    eta_min_minutes: settings.etaMinMinutes,
    eta_max_minutes: settings.etaMaxMinutes,
    review,
    repurchase_coupon: repurchaseCoupon,
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      name, phone, email, address, complement, neighborhood, city, zipCode,
      paymentMethod, deliveryType, items, total, table_id, couponCode,
      checkoutIdempotencyKey,
    } = body;

    // Abertura de mesa não é mais aceita pelo endpoint público nem com
    // userId confiado do navegador: mesa é operação admin transacional.
    if (table_id || deliveryType === "table") {
      return NextResponse.json(
        { error: "Pedido de mesa deve ser aberto pelo painel da loja" },
        { status: 403 }
      );
    }
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "Nenhum item no pedido" }, { status: 400 });
    }

    const effectiveDeliveryType = deliveryType || "delivery";
    const effectivePaymentMethod = paymentMethod || "cash";
    if (!["delivery", "pickup"].includes(effectiveDeliveryType)) {
      return NextResponse.json({ error: "Tipo de entrega inválido" }, { status: 400 });
    }
    if (!["card", "pix", "cash"].includes(effectivePaymentMethod)) {
      return NextResponse.json({ error: "Forma de pagamento inválida" }, { status: 400 });
    }
    const idempotencyKey =
      typeof checkoutIdempotencyKey === "string" && /^[A-Za-z0-9._:-]{8,120}$/.test(checkoutIdempotencyKey)
        ? checkoutIdempotencyKey
        : null;
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Chave de idempotência inválida" }, { status: 400 });
    }

    // Replay do checkout: mesmo pedido, sem baixar estoque/cupom de novo.
    const { data: existing } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("checkout_idempotency_key", idempotencyKey)
      .maybeSingle();
    if (existing) {
      const terminal =
        existing.status === "cancelled" ||
        ["expired", "cancelled", "refunded"].includes(existing.payment_status || "");
      if (terminal) {
        // Tentativa morta não volta como sucesso: o cliente descarta a
        // chave e faz uma tentativa nova (estoque/cupom já restaurados).
        return NextResponse.json(
          {
            error: "Pedido expirado. Faça um novo pedido.",
            code: "checkout_attempt_terminal",
            id: existing.id,
          },
          { status: 409 }
        );
      }
      let payment = null;
      if (existing.payment_method === "pix" && existing.payment_status === "pending") {
        try {
          payment = await ensurePixPayment(existing);
        } catch (e: any) {
          const { data: refreshed } = await supabaseAdmin
            .from("orders").select("*").eq("id", existing.id).maybeSingle();
          const nowTerminal =
            refreshed?.status === "cancelled" ||
            ["expired", "cancelled", "refunded"].includes(refreshed?.payment_status || "");
          return NextResponse.json(
            {
              error: e?.message || "Pix online indisponível no momento",
              ...(nowTerminal ? { code: "checkout_attempt_terminal", id: existing.id } : {}),
            },
            { status: e?.status || 502 }
          );
        }
      } else if (existing.payment_method === "pix") {
        payment = await latestPayment(existing.id).catch(() => null);
      }
      return NextResponse.json({
        success: true, duplicate: true, id: existing.id,
        order: { ...existing, payment: publicPayment(payment) },
      });
    }

    // Pix fail-closed ANTES de precificar/baixar estoque/queimar cupom.
    if (effectivePaymentMethod === "pix") {
      try {
        mercadoPagoConfig();
      } catch (e) {
        if (e instanceof PaymentConfigError) {
          return NextResponse.json({ error: e.message }, { status: e.status });
        }
        throw e;
      }
    }

    const productIds = [...new Set(items.map((i: any) => i?.product_id).filter((v: any) => typeof v === "string"))];
    const { data: products, error: productsError } = await supabaseAdmin
      .from("products")
      .select("id, name, price, available, track_stock, stock_quantity")
      .in("id", productIds);
    if (productsError) {
      return NextResponse.json({ error: "Erro ao buscar informações dos produtos" }, { status: 500 });
    }

    const optionValueIds = [...new Set(items.flatMap((i: any) =>
      (Array.isArray(i?.options) ? i.options : []).map((o: any) => o?.option_value_id).filter((v: any) => typeof v === "string")))];
    let optionValues: any[] = [];
    if (optionValueIds.length > 0) {
      const { data, error } = await supabaseAdmin
        .from("product_option_values")
        .select("id, option_id, name, price_modifier, available, product_options!inner(product_id, name)")
        .in("id", optionValueIds);
      if (error) {
        return NextResponse.json({ error: "Erro ao buscar informações das opções" }, { status: 500 });
      }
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

    let priced: any;
    let appliedCoupon: { id: string; code: string; phone: string } | null = null;
    try {
      const freeShippingMinCents = await fetchFreeShippingMinCents();
      const base = priceOrder({
        items, products: products || [], optionValues,
        deliveryType: effectiveDeliveryType,
        paymentMethod: effectivePaymentMethod,
        freeShippingMinCents,
        channel: "own",
        channelPrices: channelPrices || [],
      });
      let couponDiscountCents = 0;
      if (couponCode) {
        const resolved = await resolveCouponDiscount({
          code: couponCode,
          phone,
          subtotalCents: Math.round(base.subtotal * 100),
        });
        couponDiscountCents = resolved.discountCents;
        appliedCoupon = {
          id: resolved.coupon.id,
          code: resolved.coupon.code,
          phone: resolved.phone,
        };
      }
      priced = priceOrder({
        items, products: products || [], optionValues,
        deliveryType: effectiveDeliveryType,
        paymentMethod: effectivePaymentMethod,
        clientTotal: total,
        couponDiscountCents,
        freeShippingMinCents,
        channel: "own",
        channelPrices: channelPrices || [],
      });
    } catch (e) {
      if (e instanceof PricingError || e instanceof CouponError) {
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      throw e;
    }

    const fullAddress = [address, complement, neighborhood, city, zipCode].filter(Boolean).join(", ");
    const isPix = effectivePaymentMethod === "pix";
    const paymentExpiresAt = isPix
      ? new Date(Date.now() + PIX_EXPIRY_MINUTES * 60_000).toISOString()
      : null;

    const { data: created, error: createError } = await supabaseAdmin.rpc(
      "create_order_transaction",
      {
        p_order: {
          user_id: null,
          customer_name: name || "Cliente",
          customer_phone: phone || null,
          customer_email: email || null,
          delivery_address: fullAddress,
          payment_method: effectivePaymentMethod,
          delivery_type: effectiveDeliveryType,
          total: priced.total,
          delivery_fee: priced.deliveryFee,
          status: "pending",
          table_id: null,
          coupon_code: appliedCoupon?.code || null,
          discount: priced.discount || 0,
          source_channel: "own",
          payment_status: isPix ? "pending" : "not_required",
          payment_expires_at: paymentExpiresAt,
          checkout_idempotency_key: idempotencyKey,
        },
        p_items: priced.items,
        p_coupon: appliedCoupon
          ? {
              coupon_id: appliedCoupon.id,
              phone: appliedCoupon.phone,
              discount_amount: priced.couponDiscount || 0,
            }
          : null,
      }
    );
    if (createError) {
      const message = createError.message || "";
      if (/insufficient_stock/.test(message)) {
        return NextResponse.json({ error: "Estoque insuficiente" }, { status: 409 });
      }
      if (/product_unavailable/.test(message)) {
        return NextResponse.json({ error: "Produto indisponível" }, { status: 409 });
      }
      if (/coupon_limit_reached/.test(message)) {
        return NextResponse.json({ error: "Cupom já utilizado neste telefone" }, { status: 409 });
      }
      if (/coupon_unavailable/.test(message)) {
        return NextResponse.json({ error: "Cupom indisponível" }, { status: 409 });
      }
      logDbError("create_order_transaction", createError);
      return NextResponse.json(
        { error: "Não foi possível criar o pedido agora. Tente novamente em instantes." },
        { status: 503 }
      );
    }

    const order = created.order;
    let payment = null;
    if (isPix && order.payment_status === "pending") {
      try {
        payment = await ensurePixPayment(order);
      } catch (e: any) {
        console.error("Pix recusado:", {
          mpStatus: e?.mpStatus ?? null,
          mpBody: e?.mpBody ?? null,
        });
        const { data: refreshed } = await supabaseAdmin
          .from("orders").select("*").eq("id", order.id).maybeSingle();
        const nowTerminal =
          refreshed?.status === "cancelled" ||
          ["expired", "cancelled", "refunded"].includes(refreshed?.payment_status || "");
        return NextResponse.json(
          {
            error: e?.message || "Pix online indisponível no momento",
            ...(nowTerminal ? { code: "checkout_attempt_terminal", id: order.id } : {}),
          },
          { status: e?.status || 502 }
        );
      }
    } else if (isPix) {
      payment = await latestPayment(order.id).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      duplicate: Boolean(created.duplicate),
      id: order.id,
      order: { ...order, payment: publicPayment(payment) },
    });
  } catch (error) {
    console.error("Erro no servidor:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const token = searchParams.get("token");

    if (!id) {
      return NextResponse.json(
        { error: "ID do pedido não fornecido" },
        { status: 400 }
      );
    }

    const orderSelect = `
      *,
      order_items (
        *,
        products (
          name,
          image
        ),
        order_item_options (
          option_id,
          option_value_id
        )
      )
    `;

    // 1) Admin (Bearer) lê qualquer pedido.
    const auth = await requireAdmin(request);
    if (auth.ok) {
      const { data: order, error: orderError } = await supabaseAdmin
        .from("orders")
        .select(orderSelect)
        .eq("id", id)
        .single();

      if (orderError) {
        console.error("❌ Erro ao buscar pedido:", orderError);
        return NextResponse.json(
          { error: "Pedido não encontrado", details: orderError.message },
          { status: 404 }
        );
      }

      return NextResponse.json(await enrichOrder(order));
    }

    // 2) Cliente: só com o token do pedido (coluna orders.access_token,
    // criada na Etapa 1.1). Sem token -> 401; token inválido -> 404,
    // sem vazar se o pedido existe.
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select(orderSelect)
      .eq("id", id)
      .eq("access_token", token)
      .single();

    if (orderError) {
      return NextResponse.json(
        { error: "Pedido não encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json(await enrichOrder(order));
  } catch (error) {
    console.error("❌ Erro no servidor (GET orders):", error);
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    );
  }
}
