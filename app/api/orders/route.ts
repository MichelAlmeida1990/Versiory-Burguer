import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    console.log("📦 Dados recebidos na API:", JSON.stringify(body, null, 2));

    const {
      name,
      phone,
      email,
      address,
      complement,
      neighborhood,
      city,
      zipCode,
      paymentMethod,
      deliveryType,
      items,
      total,
      delivery_fee,
      table_id,
      userId, // ID do restaurante vindo do front
    } = body;

    // Validação de itens: apenas se não for abertura de mesa
    if ((!items || items.length === 0) && !table_id) {
      return NextResponse.json(
        { error: "Nenhum item no pedido" },
        { status: 400 }
      );
    }

    let validOrderItems: any[] = [];

    if (items && items.length > 0) {
      // Buscar todos os produtos do pedido
      const productIds = items.map((item: any) => item.product_id).filter(Boolean);

      if (productIds.length > 0) {
        // Buscar produtos (simples, sem restaurant_id)
        const { data: products, error: productsError } = await supabase
          .from("products")
          .select("id, name, price")
          .in("id", productIds);

        if (productsError) {
          console.error("❌ Erro ao buscar produtos:", productsError);
          return NextResponse.json(
            { error: "Erro ao buscar informações dos produtos" },
            { status: 500 }
          );
        }

        if (products && products.length > 0) {
          const validProductIds = new Set(products.map(p => p.id));
          validOrderItems = items
            .filter((item: any) => validProductIds.has(item.product_id))
            .map((item: any) => ({
              product_id: item.product_id,
              quantity: item.quantity,
              price: item.price,
              observations: item.observation || null,
            }));
        }
      }
    }

    // Combinar endereço completo
    const fullAddress = [address, complement, neighborhood, city, zipCode]
      .filter(Boolean)
      .join(', ');

    // Criar o pedido
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        customer_name: name || (table_id ? `Mesa ${table_id.substring(0, 4)}` : "Cliente"),
        customer_phone: phone || null,
        customer_email: email || null,
        delivery_address: fullAddress,
        payment_method: paymentMethod || 'cash',
        delivery_type: deliveryType || (table_id ? 'table' : 'delivery'),
        total: total || 0,
        delivery_fee: delivery_fee || 0,
        status: "pending",
        table_id: table_id || null,
        user_id: userId || null, // Vínculo com o restaurante
      })
      .select()
      .single();

    if (orderError) {
      console.error("❌ Erro ao criar pedido:", orderError);
      console.error("❌ Detalhes do erro:", {
        message: orderError.message,
        details: orderError.details,
        hint: orderError.hint,
        code: orderError.code
      });
      console.error("❌ Dados enviados:", {
        customer_name: name || (table_id ? `Mesa ${table_id.substring(0, 4)}` : "Cliente"),
        customer_phone: phone || null,
        customer_email: email || null,
        delivery_address: fullAddress,
        payment_method: paymentMethod || 'cash',
        delivery_type: deliveryType || (table_id ? 'table' : 'delivery'),
        total: total || 0,
        delivery_fee: delivery_fee || 0,
        status: "pending",
        table_id: table_id || null,
        user_id: userId || null,
      });
      return NextResponse.json(
        {
          error: "Erro ao criar pedido",
          details: orderError.message,
          hint: orderError.hint,
          code: orderError.code
        },
        { status: 500 }
      );
    }

    // Se houver uma mesa, atualizar o status dela
    if (table_id) {
      await supabase
        .from("tables")
        .update({
          status: "occupied",
          current_order_id: order.id
        })
        .eq("id", table_id);
    }

    // Inserir itens se houver
    if (validOrderItems.length > 0) {
      const itemsToInsert = validOrderItems.map(item => ({
        ...item,
        order_id: order.id
      }));

      const { error: itemsError } = await supabase
        .from("order_items")
        .insert(itemsToInsert);

      if (itemsError) {
        console.error("❌ Erro ao inserir itens do pedido:", itemsError);
      }

      // --- LÓGICA DE BAIXA DE ESTOQUE ---
      for (const item of validOrderItems) {
        try {
          // 1. Verificar se o produto rastreia estoque
          const { data: productData } = await supabase
            .from("products")
            .select("track_stock, stock_quantity")
            .eq("id", item.product_id)
            .single();

          if (productData?.track_stock) {
            // 2. Decrementar estoque usando rpc ou update direto (update aqui para simplicidade)
            const newQuantity = (productData.stock_quantity || 0) - (item.quantity || 0);

            await supabase
              .from("products")
              .update({ stock_quantity: Math.max(0, newQuantity) })
              .eq("id", item.product_id);

            console.log(`📦 Estoque atualizado para o produto ${item.product_id}: ${newQuantity}`);
          }
        } catch (stockError) {
          console.error("❌ Erro ao atualizar estoque do produto:", item.product_id, stockError);
        }
      }
      // ---------------------------------
    }

    return NextResponse.json({
      success: true,
      id: order.id,
      order,
    });

  } catch (error) {
    console.error("❌ Erro no servidor:", error);
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    );
  }
} export async function GET(request: NextRequest) {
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

      return NextResponse.json(order);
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

    return NextResponse.json(order);
  } catch (error) {
    console.error("❌ Erro no servidor (GET orders):", error);
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    );
  }
}
