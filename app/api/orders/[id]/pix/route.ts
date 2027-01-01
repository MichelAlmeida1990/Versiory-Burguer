import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";
import {
  ensurePixPayment,
  publicPayment,
  reconcilePixPayment,
} from "@/lib/payment-server";
import { enforceRateLimit } from "@/lib/api-guard";
import { readJsonBody, MAX_SMALL_BODY_BYTES } from "@/lib/rate-limit";

// Cria/reaproveita o QR Pix do pedido. Dono usa o token do pedido;
// admin usa Bearer. Nunca expõe id do provedor nem segredo.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const limited = await enforceRateLimit(request, "orders:pix");
    if (limited) return limited;
    const { id } = await params;
    const body = await readJsonBody(request, MAX_SMALL_BODY_BYTES).catch(() => ({}));
    const auth = await requireAdmin(request);
    let query = supabaseAdmin.from("orders").select("*").eq("id", id);
    if (!auth.ok) {
      if (!body?.token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      query = query.eq("access_token", body.token);
    }
    const { data: order, error } = await query.maybeSingle();
    if (error || !order) {
      return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });
    }
    const reconciled = await reconcilePixPayment(order).catch(() => null);
    const { data: current } = await supabaseAdmin
      .from("orders").select("*").eq("id", id).maybeSingle();
    const payment =
      current?.payment_status === "pending"
        ? await ensurePixPayment(current)
        : reconciled;
    return NextResponse.json({
      order_id: id,
      payment_status: current?.payment_status || order.payment_status,
      payment: publicPayment(payment),
    });
  } catch (error: any) {
    // Só campos técnicos no log: a mensagem do provedor pode trazer dados do pagador.
    console.error("Erro ao gerar Pix:", {
      name: error?.name ?? null,
      code: error?.code ?? null,
      status: error?.status ?? null,
      mpStatus: error?.mpStatus ?? null,
    });
    return NextResponse.json(
      { error: "Não foi possível gerar o Pix agora. Tente novamente." },
      { status: error?.status || 502 }
    );
  }
}
