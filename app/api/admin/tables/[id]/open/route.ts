import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";
import { logDbError } from "@/lib/db-error";

function idempotencyKey(body: any) {
  const key = body?.idempotencyKey;
  return typeof key === "string" && /^[A-Za-z0-9._:-]{8,120}$/.test(key) ? key : null;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const key = idempotencyKey(body);
  if (!key) return NextResponse.json({ error: "Chave de idempotência inválida" }, { status: 400 });
  const { data, error } = await supabaseAdmin.rpc("open_table_transaction", {
    p_table_id: id,
    p_customer_name: typeof body.customerName === "string" ? body.customerName.slice(0, 120) : null,
    p_actor_id: auth.userId,
    p_idempotency_key: key,
  });
  if (error) {
    logDbError("open_table_transaction", error);
    const status = /table_not_found/.test(error.message || "") ? 404 : /table_occupied|idempotency_conflict/.test(error.message || "") ? 409 : 503;
    return NextResponse.json({ error: status === 404 ? "Mesa não encontrada" : status === 409 ? "Mesa já ocupada. Atualize a tela." : "Não foi possível abrir a mesa agora. Tente novamente." }, { status });
  }
  return NextResponse.json({ success: true, ...data });
}
