export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/api-guard";
import { supabaseAdmin } from "@/lib/supabase-server";

// "Mais pedidos" baseado em pedidos reais (order_items agregados).
// Retorna só ids + quantidade vendida; o front cruza com o catálogo
// público. Sem pedidos suficientes, o front cai para os destaques
// configurados (products.featured).
export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "products:popular");
  if (limited) return limited;
  try {
    const { data, error } = await supabaseAdmin
      .from("order_items")
      .select("product_id, quantity")
      .not("product_id", "is", null)
      .limit(5000);
    if (error) return NextResponse.json({ popular: [] });
    const totals = new Map<string, number>();
    for (const row of data || []) {
      totals.set(
        row.product_id,
        (totals.get(row.product_id) || 0) + (row.quantity || 0)
      );
    }
    const popular = [...totals.entries()]
      .map(([product_id, quantity]) => ({ product_id, quantity }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 8);
    return NextResponse.json({ popular });
  } catch {
    return NextResponse.json({ popular: [] });
  }
}
