import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";

// Configuração de promoção da loja (frete grátis a partir de R$ X).
export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { data, error } = await supabaseAdmin
    .from("store_promotion_settings")
    .select("free_shipping_min")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    return NextResponse.json(
      { error: "Configuração indisponível — aplique supabase/CONVERSAO_V1.sql" },
      { status: 503 }
    );
  }
  return NextResponse.json({
    free_shipping_min: data?.free_shipping_min ?? null,
  });
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const raw = body?.free_shipping_min;
  const value =
    raw === null || raw === "" || raw === undefined ? null : Number(raw);
  if (value !== null && (!Number.isFinite(value) || value < 0)) {
    return NextResponse.json({ error: "Valor inválido" }, { status: 400 });
  }
  const { error } = await supabaseAdmin
    .from("store_promotion_settings")
    .upsert({
      id: 1,
      free_shipping_min: value === 0 ? null : value,
      updated_at: new Date().toISOString(),
    });
  if (error) {
    return NextResponse.json(
      { error: "Erro ao salvar — aplique supabase/CONVERSAO_V1.sql" },
      { status: 503 }
    );
  }
  return NextResponse.json({ success: true, free_shipping_min: value });
}
