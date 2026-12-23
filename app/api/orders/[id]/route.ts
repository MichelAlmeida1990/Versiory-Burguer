import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin-auth";
import { readJsonBody, BodyTooLargeError, MAX_SMALL_BODY_BYTES } from "@/lib/rate-limit";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: orderId } = await params;
    const body = await readJsonBody(request, MAX_SMALL_BODY_BYTES);
    const {
      customer_name,
      customer_phone,
      customer_email,
      delivery_address,
      status,
    } = body;
    // Total, taxa e forma de pagamento são do servidor/pagamento:
    // edição crua pelo admin quebraria Pix, canal e conciliação.
    if (body.total !== undefined || body.delivery_fee !== undefined || body.payment_method !== undefined) {
      return NextResponse.json(
        { error: "Total, taxa e pagamento não são editáveis diretamente" },
        { status: 409 }
      );
    }

    // Status só muda pela matriz única em PATCH /status (cancelar
    // restaura estoque/cupom; pago exige estorno). PUT aqui é só
    // edição cadastral — status cru furava a matriz.
    if (status !== undefined && status !== null) {
      return NextResponse.json(
        { error: "Status muda só pelo fluxo de status do pedido", code: "use_status_flow" },
        { status: 409 }
      );
    }
    const { data: currentOrder } = await supabaseAdmin
      .from("orders")
      .select("status, payment_method, payment_status")
      .eq("id", orderId)
      .maybeSingle();
    if (!currentOrder) {
      return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });
    }
    // Atualizar pedido
    const { data: updatedOrder, error: updateError } = await supabaseAdmin
      .from("orders")
      .update({
        customer_name,
        customer_phone,
        customer_email,
        delivery_address,
        updated_at: new Date().toISOString(),
      })
      .eq("id", orderId)
      .select()
      .single();

    if (updateError) throw updateError;

    return NextResponse.json(updatedOrder);
  } catch (error: any) {
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Erro ao atualizar pedido:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar pedido" },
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
      .select("id, payment_status, inventory_restored_at")
      .eq("id", orderId)
      .single();

    if (checkError || !existingOrder) {
      return NextResponse.json(
        { error: "Pedido não encontrado" },
        { status: 404 }
      );
    }

    if (existingOrder.payment_status === "paid") {
      return NextResponse.json(
        { error: "Pedido pago não pode ser apagado; use estorno/cancelamento registrado" },
        { status: 409 }
      );
    }
    if (!existingOrder.inventory_restored_at) {
      const { error: restoreError } = await supabaseAdmin.rpc("cancel_order_restore", {
        p_order_id: orderId,
        p_reason: "cancelled",
      });
      if (restoreError) throw restoreError;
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
