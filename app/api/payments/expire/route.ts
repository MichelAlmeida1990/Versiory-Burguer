import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { reconcilePixPayment } from "@/lib/payment-server";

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
  return NextResponse.json({ processed });
}

// Vercel Cron chama GET e envia Authorization: Bearer <CRON_SECRET>;
// POST fica para agendador externo autenticado.
export const GET = expirePayments;
export const POST = expirePayments;
