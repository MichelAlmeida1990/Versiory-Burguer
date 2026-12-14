import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin-auth";
import { ensureRepurchaseCoupon } from "@/lib/retention-server";

const ALLOWED_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "delivering",
  "delivered",
  "cancelled",
] as const;

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const { status } = body;
    const { id: orderId } = await params;

    if (!orderId || !status) {
      return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
    }

    if (
      !ALLOWED_STATUSES.includes(status as (typeof ALLOWED_STATUSES)[number])
    ) {
      return NextResponse.json({ error: "Status inválido" }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from("orders")
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", orderId)
      .select();

    if (error) {
      console.error("Erro ao atualizar status do pedido:", orderId, error.message);
      return NextResponse.json(
        { error: `Erro update: ${error.message}` },
        { status: 500 }
      );
    }

    if (!data || data.length === 0) {
      return NextResponse.json(
        { error: "Pedido não encontrado" },
        { status: 404 }
      );
    }

    // Entregou: gera o cupom de recompra (se ligado no admin).
    // Best-effort — nunca derruba a mudança de status.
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
  } catch (error: any) {
    console.error("Erro ao atualizar status do pedido:", error?.message);
    return NextResponse.json(
      { error: error.message || "Erro desconhecido" },
      { status: 500 }
    );
  }
}
