import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin-auth";

const ALLOWED_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "delivering",
  "delivered",
  "cancelled",
] as const;

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: orderId } = await params;
    const body = await request.json();
    const {
      customer_name,
      customer_phone,
      customer_email,
      delivery_address,
      total,
      delivery_fee,
      payment_method,
      status,
    } = body;

    if (
      status !== undefined &&
      status !== null &&
      !ALLOWED_STATUSES.includes(status as (typeof ALLOWED_STATUSES)[number])
    ) {
      return NextResponse.json({ error: "Status inválido" }, { status: 400 });
    }

    // Buscar pedido atual para verificar mudança de status
    const { data: currentOrder } = await supabaseAdmin
      .from("orders")
      .select("status")
      .eq("id", orderId)
      .single();

    // Atualizar pedido
    const { data: updatedOrder, error: updateError } = await supabaseAdmin
      .from("orders")
      .update({
        customer_name,
        customer_phone,
        customer_email,
        delivery_address,
        total,
        delivery_fee,
        payment_method,
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", orderId)
      .select()
      .single();

    if (updateError) throw updateError;

    // Se o status mudou, registrar no histórico
    if (status && currentOrder && currentOrder.status !== status) {
      await supabaseAdmin.from("order_status_history").insert({
        order_id: orderId,
        status,
      });
    }

    return NextResponse.json(updatedOrder);
  } catch (error: any) {
    console.error("Erro ao atualizar pedido:", error);
    return NextResponse.json(
      { error: error.message || "Erro ao atualizar pedido" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: orderId } = await params;

    if (!orderId) {
      return NextResponse.json(
        { error: "ID do pedido é obrigatório" },
        { status: 400 }
      );
    }

    // Primeiro, verificar se o pedido existe
    const { data: existingOrder, error: checkError } = await supabaseAdmin
      .from("orders")
      .select("id")
      .eq("id", orderId)
      .single();

    if (checkError || !existingOrder) {
      return NextResponse.json(
        { error: "Pedido não encontrado" },
        { status: 404 }
      );
    }

    // Deletar pedido (os order_items serão deletados automaticamente por CASCADE)
    const { data, error: deleteError } = await supabaseAdmin
      .from("orders")
      .delete()
      .eq("id", orderId)
      .select();

    if (deleteError) {
      console.error("Erro do Supabase ao deletar:", deleteError);
      throw deleteError;
    }

    return NextResponse.json({ success: true, deleted: data });
  } catch (error: any) {
    console.error("Erro ao deletar pedido:", error);
    return NextResponse.json(
      {
        error: error.message || "Erro ao deletar pedido",
        details: error.details || error.hint || null,
      },
      { status: 500 }
    );
  }
}
