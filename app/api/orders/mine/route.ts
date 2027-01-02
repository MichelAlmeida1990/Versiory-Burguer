export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import { enforceRateLimit } from "@/lib/api-guard";
import { logDbError } from "@/lib/db-error";

// Lista "meus pedidos" do cliente logado. O e-mail vem da sessão validada
// no servidor, nunca do navegador. Só o que a lista mostra: sem endereço,
// telefone ou access_token.
export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "orders:read");
  if (limited) return limited;

  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
  const email = userData?.user?.email?.trim().toLowerCase();
  if (userError || !email || !userData.user?.email_confirmed_at) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("id, status, total, created_at, order_items(quantity, products(name))")
    .eq("customer_email", email)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    logDbError("list_my_orders", error);
    return NextResponse.json({ error: "Não foi possível carregar os pedidos." }, { status: 503 });
  }
  return NextResponse.json({ orders: data || [] });
}
