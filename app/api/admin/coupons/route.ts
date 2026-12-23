export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";
import { normalizeCouponCode } from "@/lib/coupons";
import { logDbError } from "@/lib/db-error";

// Gestão de cupons (admin). Tabela sem leitura pública: tudo via
// service-role atrás de requireAdmin.

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { data, error } = await supabaseAdmin
    .from("coupons")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    logDbError("admin coupons list", error);
    return NextResponse.json(
      { error: "Cupons indisponíveis no momento. Tente novamente." },
      { status: 503 }
    );
  }
  return NextResponse.json({ coupons: data || [] });
}

function sanitize(body: any) {
  const discountType = body?.discount_type === "fixed" ? "fixed" : "percent";
  const discountValue = Number(body?.discount_value);
  if (!Number.isFinite(discountValue) || discountValue <= 0) return null;
  if (discountType === "percent" && discountValue > 100) return null;
  return {
    code: normalizeCouponCode(body?.code),
    discount_type: discountType,
    discount_value: discountValue,
    min_subtotal: Math.max(0, Number(body?.min_subtotal) || 0),
    max_uses_per_phone:
      body?.max_uses_per_phone === null || body?.max_uses_per_phone === ""
        ? null
        : Math.max(1, Math.floor(Number(body.max_uses_per_phone)) || 1),
    // Teto global e teto de desconto (Lote C): vazio = sem teto.
    max_uses:
      body?.max_uses === null || body?.max_uses === "" || body?.max_uses === undefined
        ? null
        : Math.max(1, Math.floor(Number(body.max_uses)) || 1),
    max_discount:
      body?.max_discount === null || body?.max_discount === "" || body?.max_discount === undefined
        ? null
        : Math.max(0, Number(body.max_discount) || 0) || null,
    starts_at: body?.starts_at || null,
    expires_at: body?.expires_at || null,
    active: body?.active !== false,
    updated_at: new Date().toISOString(),
  };
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const payload = sanitize(await request.json().catch(() => null));
  if (!payload || !payload.code) {
    return NextResponse.json({ error: "Dados do cupom inválidos" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("coupons")
    .insert(payload)
    .select()
    .single();
  if (error) {
    return NextResponse.json(
      { error: error.message?.includes("duplicate") ? "Já existe cupom com esse código" : "Erro ao criar cupom" },
      { status: 400 }
    );
  }
  return NextResponse.json({ coupon: data });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  if (!body?.id) {
    return NextResponse.json({ error: "ID do cupom não fornecido" }, { status: 400 });
  }
  const payload = sanitize(body);
  if (!payload || !payload.code) {
    return NextResponse.json({ error: "Dados do cupom inválidos" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("coupons")
    .update(payload)
    .eq("id", body.id)
    .select()
    .single();
  if (error) {
    return NextResponse.json({ error: "Erro ao atualizar cupom" }, { status: 400 });
  }
  return NextResponse.json({ coupon: data });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID do cupom não fornecido" }, { status: 400 });
  }
  const { error } = await supabaseAdmin.from("coupons").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: "Erro ao excluir cupom" }, { status: 400 });
  }
  return NextResponse.json({ success: true });
}
