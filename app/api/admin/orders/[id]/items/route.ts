import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const key = body?.idempotencyKey;
  if (typeof key !== "string" || !/^[A-Za-z0-9._:-]{8,120}$/.test(key)) {
    return NextResponse.json({ error: "Chave de idempotência inválida" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin.rpc("add_table_item_transaction", {
    p_order_id: id,
    p_product_id: body.productId,
    p_quantity: body.quantity || 1,
    p_actor_id: auth.userId,
    p_idempotency_key: key,
  });
  if (error) {
    const message = error.message || "";
    const status = /insufficient_stock|product_unavailable|table_order_not_open|idempotency_conflict/.test(message) ? 409
      : /invalid_quantity/.test(message) ? 400 : 503;
    return NextResponse.json({
      error: status === 409 ? "Item indisponível ou mesa já fechada"
        : status === 400 ? "Quantidade inválida"
        : "Erro ao adicionar item — aplique supabase/PIX_CANAL_MESAS_V1.sql",
    }, { status });
  }
  return NextResponse.json({ success: true, ...data });
}
