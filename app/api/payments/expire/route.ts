import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { cancelOrderRestore, reconcilePixPayment, NON_PIX_PENDING_TTL_MINUTES } from "@/lib/payment-server";

// Varredura de Pix expirado. Protegida por CRON_SECRET; reconcilia no
// MP antes de expirar e restaura estoque/cupom uma única vez via RPC.
async function expirePayments(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const auth = request.headers.get("authorization") || "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data: orders, error } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("payment_method", "pix")
    .eq("payment_status", "pending")
    .lte("payment_expires_at", new Date().toISOString())
    .limit(100);
  if (error) return NextResponse.json({ error: "Falha na varredura" }, { status: 503 });

  let processed = 0;
  for (const order of orders || []) {
    try {
      await reconcilePixPayment(order, true);
      processed += 1;
    } catch {
      // Próxima varredura tenta de novo; nunca expira por chute.
    }
  }

  // Não-Pix (dinheiro/cartão na entrega) pendente sem aceite também
  // expira: flood não segura estoque/cupom para sempre.
  const staleBefore = new Date(
    Date.now() - NON_PIX_PENDING_TTL_MINUTES * 60_000
  ).toISOString();
  const { data: staleOrders } = await supabaseAdmin
    .from("orders")
    .select("id")
    .eq("status", "pending")
    .eq("payment_status", "not_required")
    // Comanda de mesa também é pending/not_required: não expira sozinha.
    .is("table_id", null)
    .lte("created_at", staleBefore)
    .limit(100);
  let expiredNonPix = 0;
  for (const stale of staleOrders || []) {
    try {
      const result = await cancelOrderRestore(stale.id, "expired");
      if (result?.changed) expiredNonPix += 1;
    } catch {
      // Próxima varredura tenta de novo.
    }
  }
  return NextResponse.json({ processed, expired_non_pix: expiredNonPix });
}

// Vercel Cron chama GET e envia Authorization: Bearer <CRON_SECRET>;
// POST fica para agendador externo autenticado.
export const GET = expirePayments;
export const POST = expirePayments;
