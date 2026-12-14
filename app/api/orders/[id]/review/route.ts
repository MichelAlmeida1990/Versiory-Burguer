import { NextRequest, NextResponse } from "next/server";
import { createOrderReview } from "@/lib/retention-server";
import { RetentionError } from "@/lib/retention";

// Avaliação pós-pedido: 1 por pedido, só entregue, token do pedido
// valida no servidor (nunca confia no front).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const review = await createOrderReview({
      orderId: id,
      token: body?.token,
      rating: body?.rating,
      tags: body?.tags,
      comment: body?.comment,
    });
    return NextResponse.json({ success: true, review });
  } catch (e) {
    if (e instanceof RetentionError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("Erro ao avaliar pedido:", e);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}
