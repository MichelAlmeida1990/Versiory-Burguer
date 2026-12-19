export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { priceOrder, PricingError } from "@/lib/order-pricing";
import { supabaseAdmin } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin-auth";
import { CouponError } from "@/lib/coupons";
import {
  fetchFreeShippingMinCents,
  registerCouponRedemption,
  resolveCouponDiscount,
} from "@/lib/coupon-server";
import {
  ensureRepurchaseCoupon,
  fetchOrderReview,
  fetchRetentionSettings,
} from "@/lib/retention-server";

// Enriquece o pedido p/ acompanhamento: WhatsApp da loja, ETA
// cadastrado, avaliação existente e cupom de recompra (se entregue).
async function enrichOrder(order: any) {
  const [settings, review, repurchaseCoupon] = await Promise.all([
    fetchRetentionSettings(),
    fetchOrderReview(order.id),
    ensureRepurchaseCoupon(order),
  ]);
  return {
    ...order,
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
      paymentMethod, deliveryType, items, total, table_id, userId, couponCode,
    } = body;

    const isTableOpening = Boolean(table_id) && (!items || items.length === 0);
    if ((!items || items.length === 0) && !table_id) {
      return NextResponse.json({ error: "Nenhum item no pedido" }, { status: 400 });
    }

    const effectiveDeliveryType = deliveryType || (table_id ? "table" : "delivery");
    const effectivePaymentMethod = paymentMethod || "cash";
    if (!["delivery", "pickup", "table"].includes(effectiveDeliveryType)) {
      return NextResponse.json({ error: "Tipo de entrega inválido" }, { status: 400 });
    }
    if (!["card", "pix", "cash"].includes(effectivePaymentMethod)) {
      return NextResponse.json({ error: "Forma de pagamento inválida" }, { status: 400 });
    }

    // Precificação no servidor: preço/total/taxa/desconto do cliente são
    // ignorados (total declarado divergente = 409). Só ids e quantidades
    // são aceitos; valores vêm do catálogo.
    let priced: any = { items: [], subtotal: 0, deliveryFee: 0, discount: 0, couponDiscount: 0, freeShipping: false, total: 0 };
    let appliedCoupon: { id: string; code: string; phone: string } | null = null;
    if (!isTableOpening) {
      const productIds = [...new Set((items as any[]).map((i) => i?.product_id).filter((v) => typeof v === "string"))];
      const { data: products, error: productsError } = await supabaseAdmin
        .from("products")
        .select("id, name, price, available, track_stock, stock_quantity")
        .in("id", productIds);
      if (productsError) {
        console.error("Erro ao buscar produtos:", productsError);
        return NextResponse.json({ error: "Erro ao buscar informações dos produtos" }, { status: 500 });
      }

      const optionValueIds = [...new Set((items as any[]).flatMap((i) =>
        (Array.isArray(i?.options) ? i.options : []).map((o: any) => o?.option_value_id).filter((v: any) => typeof v === "string")))];
      let optionValues: any[] = [];
      if (optionValueIds.length > 0) {
        const { data, error } = await supabaseAdmin
          .from("product_option_values")
          .select("id, option_id, name, price_modifier, available, product_options!inner(product_id, name)")
          .in("id", optionValueIds);
        if (error) {
          console.error("Erro ao buscar opções:", error);
          return NextResponse.json({ error: "Erro ao buscar informações das opções" }, { status: 500 });
        }
        optionValues = (data || []).map((v: any) => ({
          ...v,
          product_id: v.product_options?.product_id,
          option_name: v.product_options?.name ?? null,
        }));
      }

      try {
        // Cupom e frete grátis: regra conferida no servidor. Primeiro
        // precifica sem cupom p/ conhecer o subtotal real, valida o
        // cupom contra ele e reprecifica com o desconto.
        const freeShippingMinCents = await fetchFreeShippingMinCents();
        const base = priceOrder({
          items, products: products || [], optionValues,
          deliveryType: effectiveDeliveryType,
          paymentMethod: effectivePaymentMethod,
          freeShippingMinCents,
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
        });
      } catch (e) {
        if (e instanceof PricingError || e instanceof CouponError) {
          return NextResponse.json({ error: e.message }, { status: e.status });
        }
        throw e;
      }
    }

    const fullAddress = [address, complement, neighborhood, city, zipCode].filter(Boolean).join(", ");

    const orderPayload: any = {
      customer_name: name || (table_id ? `Mesa ${String(table_id).substring(0, 4)}` : "Cliente"),
      customer_phone: phone || null,
      customer_email: email || null,
      delivery_address: fullAddress,
      payment_method: effectivePaymentMethod,
      delivery_type: effectiveDeliveryType,
      total: priced.total,
      delivery_fee: priced.deliveryFee,
      status: "pending",
      table_id: table_id || null,
      user_id: userId || null,
      coupon_code: appliedCoupon?.code || null,
      discount: priced.discount || 0,
    };
    let { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert(orderPayload)
      .select()
      .single();
    // Migration CONVERSAO_V1 ainda não aplicada: colunas coupon_code/
    // discount não existem — grava sem elas em vez de quebrar o pedido.
    if (orderError && /coupon_code|discount/.test(orderError.message || "")) {
      const { coupon_code, discount, ...legacyPayload } = orderPayload;
      ({ data: order, error: orderError } = await supabaseAdmin
        .from("orders")
        .insert(legacyPayload)
        .select()
        .single());
    }

    if (orderError) {
      console.error("Erro ao criar pedido:", orderError);
      return NextResponse.json(
        { error: "Erro ao criar pedido", details: orderError.message, hint: orderError.hint, code: orderError.code },
        { status: 500 }
      );
    }

    if (appliedCoupon) {
      await registerCouponRedemption({
        couponId: appliedCoupon.id,
        phone: appliedCoupon.phone,
        orderId: order.id,
      });
    }

    if (table_id) {
      await supabaseAdmin.from("tables").update({ status: "occupied", current_order_id: order.id }).eq("id", table_id);
    }

    if (priced.items.length > 0) {
      const { data: insertedItems, error: itemsError } = await supabaseAdmin
        .from("order_items")
        .insert(priced.items.map((item: any) => ({
          order_id: order.id,
          product_id: item.product_id,
          quantity: item.quantity,
          price: item.price,
          observations: item.observations,
        })))
        .select("id, product_id");

      if (itemsError) {
        console.error("Erro ao inserir itens do pedido:", itemsError);
      } else if (insertedItems) {
        // Opções escolhidas, com modificador do banco (não do cliente)
        const optionRows = priced.items.flatMap((item: any, idx: number) =>
          item.options.map((opt: any) => ({ order_item_id: insertedItems[idx]?.id, ...opt }))
        ).filter((r: any) => r.order_item_id);
        if (optionRows.length > 0) {
          const { error: optError } = await supabaseAdmin.from("order_item_options").insert(optionRows);
          if (optError) console.error("Erro ao inserir opções do pedido:", optError);
        }
      }

      // Baixa de estoque (quantidade já validada na precificação)
      for (const item of priced.items as any[]) {
        try {
          const { data: productData } = await supabaseAdmin
            .from("products").select("track_stock, stock_quantity").eq("id", item.product_id).single();
          if (productData?.track_stock) {
            const newQuantity = Math.max(0, (productData.stock_quantity || 0) - item.quantity);
            await supabaseAdmin.from("products").update({ stock_quantity: newQuantity }).eq("id", item.product_id);
          }
        } catch (stockError) {
          console.error("Erro ao atualizar estoque do produto:", item.product_id, stockError);
        }
      }
    }

    return NextResponse.json({ success: true, id: order.id, order });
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
