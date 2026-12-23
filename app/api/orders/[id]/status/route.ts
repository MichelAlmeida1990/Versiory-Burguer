import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureRepurchaseCoupon } from "@/lib/retention-server";
import {
  cancelOrderRestore,
  latestPayment,
  reconcilePixPayment,
} from "@/lib/payment-server";
import { canTransition, isOrderStatus } from "@/lib/order-status";
import { readJsonBody, BodyTooLargeError, MAX_SMALL_BODY_BYTES } from "@/lib/rate-limit";

// Única porta de mudança de status (admin): matriz de transições,
// cancelamento restaura estoque/cupom, pedido pago só sai pelo
// estorno confirmado pelo provedor (nunca por status cru).
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await readJsonBody(request, MAX_SMALL_BODY_BYTES);
    const { status } = body;
    const { id: orderId } = await params;

    if (!orderId || !isOrderStatus(status)) {
      return NextResponse.json({ error: "Status inválido" }, { status: 400 });
    }

    const { data: current } = await supabaseAdmin
      .from("orders").select("*").eq("id", orderId).maybeSingle();
    if (!current) {
      return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });
    }
    if (current.payment_method === "pix" && current.payment_status === "pending") {
      await reconcilePixPayment(current, true).catch(() => null);
      const { data: refreshed } = await supabaseAdmin
        .from("orders").select("*").eq("id", orderId).maybeSingle();
      if (refreshed) Object.assign(current, refreshed);
    }

    if (!canTransition(current.status, status)) {
      return NextResponse.json(
        {
          error: `Transição inválida: ${current.status} → ${status}`,
          code: "invalid_transition",
        },
        { status: 409 }
      );
    }
    if (
      current.payment_method === "pix" &&
      current.payment_status === "pending" &&
      !["pending", "cancelled"].includes(status)
    ) {
      return NextResponse.json(
        { error: "Aguardando pagamento Pix — pedido ainda não vai para a cozinha" },
        { status: 409 }
      );
    }

    if (status === "cancelled" && current.status !== "cancelled") {
      if (current.payment_status === "paid") {
        // Fluxo de estorno sem inventar: registra a solicitação no
        // pagamento; o cancelamento só fecha quando o MP confirmar
        // o estorno (webhook/reconcile → mark_pix_order_refunded).
        const payment = await latestPayment(orderId).catch(() => null);
        if (payment) {
          await supabaseAdmin
            .from("payments")
            .update({
              audit: {
                ...(payment.audit || {}),
                refund_required: true,
                refund_requested_at: new Date().toISOString(),
                refund_requested_by: auth.userId,
                refund_reason: "cancelamento_admin",
              },
              updated_at: new Date().toISOString(),
            })
            .eq("id", payment.id);
        }
        return NextResponse.json(
          {
            error:
              "Pedido pago: estorne no Mercado Pago; o cancelamento fecha quando o estorno for confirmado. Solicitação registrada.",
            code: "refund_required",
          },
          { status: 409 }
        );
      }
      const result = await cancelOrderRestore(orderId, "cancelled");
      return NextResponse.json({
        success: true,
        data: result.order,
        repurchase_coupon: null,
      });
    }

    if (status !== current.status) {
      // Update condicionado ao status lido: corrida entre admins
      // não aplica transição sobre estado já mudado.
      const { data, error } = await supabaseAdmin
        .from("orders")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", orderId)
        .eq("status", current.status)
        .select();
      if (error) {
        console.error("Erro ao atualizar status do pedido:", orderId, error.message);
        return NextResponse.json({ error: "Erro ao atualizar status" }, { status: 500 });
      }
      if (!data || data.length === 0) {
        return NextResponse.json(
          { error: "Pedido mudou de status; recarregue e tente de novo", code: "invalid_transition" },
          { status: 409 }
        );
      }
      await supabaseAdmin.from("order_status_history").insert({
        order_id: orderId,
        status,
      });
      let repurchaseCoupon = null;
      if (status === "delivered") {
        repurchaseCoupon = await ensureRepurchaseCoupon(data[0]);
      }
      return NextResponse.json({
        success: true,
        data: data[0],
        repurchase_coupon: repurchaseCoupon,
        message: "Status atualizado com sucesso",
      });
    }

    return NextResponse.json({
      success: true,
      data: current,
      repurchase_coupon: null,
      message: "Status atualizado com sucesso",
    });
  } catch (error: any) {
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Erro ao atualizar status do pedido:", error?.message);
    return NextResponse.json(
      { error: "Erro ao atualizar status" },
      { status: 500 }
    );
  }
}
