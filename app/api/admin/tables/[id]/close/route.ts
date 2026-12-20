import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";
import { logDbError } from "@/lib/db-error";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const key = body?.idempotencyKey;
  if (typeof key !== "string" || !/^[A-Za-z0-9._:-]{8,120}$/.test(key)) {
    return NextResponse.json({ error: "Chave de idempotência inválida" }, { status: 400 });
  }
  if (!body.expectedOrderId) {
    return NextResponse.json({ error: "Pedido da mesa não informado" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin.rpc("close_table_transaction", {
    p_table_id: id,
    p_expected_order_id: body.expectedOrderId,
    p_payment_method: body.paymentMethod || "cash",
    p_actor_id: auth.userId,
    p_idempotency_key: key,
  });
  if (error) {
    logDbError("close_table_transaction", error);
    const message = error.message || "";
    const status = /table_not_found/.test(message) ? 404
      : /table_order_changed|table_not_occupied|table_order_not_open|table_order_empty|idempotency_conflict/.test(message) ? 409
      : /invalid_payment_method/.test(message) ? 400 : 503;
    return NextResponse.json({
      error: /table_order_empty/.test(message) ? "Comanda vazia não fecha como venda. Adicione itens ou cancele a comanda." : status === 409 ? "A mesa mudou. Atualize e confira antes de fechar."
        : status === 404 ? "Mesa não encontrada"
        : status === 400 ? "Forma de pagamento inválida"
        : "Não foi possível fechar a mesa agora. Tente novamente.",
    }, { status });
  }
  return NextResponse.json({ success: true, ...data });
}
