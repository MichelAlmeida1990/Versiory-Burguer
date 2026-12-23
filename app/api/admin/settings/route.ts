export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";
import { whatsappNumber } from "@/lib/whatsapp-notify";
import { logDbError } from "@/lib/db-error";

// Configuração da loja: frete grátis, WhatsApp, faixa de tempo (ETA)
// e cupom de recompra. Colunas da retenção vêm de RETENCAO_V1.sql;
// sem a migration, GET/PUT degradam para só frete grátis.
const BASE_COLUMNS = "free_shipping_min";
const RETENTION_COLUMNS =
  "free_shipping_min, whatsapp_number, eta_min_minutes, eta_max_minutes, repurchase_enabled, repurchase_type, repurchase_value, repurchase_valid_days, is_open, opening_hours, min_order_value";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  let { data, error } = await supabaseAdmin
    .from("store_promotion_settings")
    .select(RETENTION_COLUMNS)
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    ({ data, error } = await supabaseAdmin
      .from("store_promotion_settings")
      .select(BASE_COLUMNS)
      .eq("id", 1)
      .maybeSingle());
  }
  if (error) {
    logDbError("admin settings get", error);
    return NextResponse.json(
      { error: "Configuração indisponível no momento. Tente novamente." },
      { status: 503 }
    );
  }
  const d: any = data || {};
  return NextResponse.json({
    free_shipping_min: d.free_shipping_min ?? null,
    whatsapp_number: d.whatsapp_number ?? null,
    eta_min_minutes: d.eta_min_minutes ?? null,
    eta_max_minutes: d.eta_max_minutes ?? null,
    repurchase_enabled: d.repurchase_enabled ?? false,
    repurchase_type: d.repurchase_type ?? "percent",
    repurchase_value: d.repurchase_value ?? null,
    repurchase_valid_days: d.repurchase_valid_days ?? 30,
    is_open: d.is_open ?? null,
    opening_hours: d.opening_hours ?? null,
    min_order_value: d.min_order_value ?? null,
  });
}

function optionalNumber(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : NaN;
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }

  const patch: Record<string, any> = {
    id: 1,
    updated_at: new Date().toISOString(),
  };

  const freeShipping = optionalNumber(body.free_shipping_min);
  if (freeShipping !== undefined) {
    if (freeShipping !== null && (Number.isNaN(freeShipping) || freeShipping < 0)) {
      return NextResponse.json({ error: "Valor de frete grátis inválido" }, { status: 400 });
    }
    patch.free_shipping_min = freeShipping === 0 ? null : freeShipping;
  }

  if (body.whatsapp_number !== undefined) {
    const canonical = body.whatsapp_number ? whatsappNumber(body.whatsapp_number) : null;
    if (body.whatsapp_number && !canonical) {
      return NextResponse.json({ error: "WhatsApp da loja inválido" }, { status: 400 });
    }
    patch.whatsapp_number = canonical;
  }

  for (const field of ["eta_min_minutes", "eta_max_minutes"] as const) {
    const value = optionalNumber(body[field]);
    if (value !== undefined) {
      if (value !== null && (!Number.isInteger(value) || value <= 0 || value > 600)) {
        return NextResponse.json({ error: "Tempo estimado inválido" }, { status: 400 });
      }
      patch[field] = value;
    }
  }
  let etaMin = patch.eta_min_minutes;
  let etaMax = patch.eta_max_minutes;
  if (etaMin === undefined || etaMax === undefined) {
    const { data: current } = await supabaseAdmin
      .from("store_promotion_settings")
      .select("eta_min_minutes, eta_max_minutes")
      .eq("id", 1)
      .maybeSingle();
    if (etaMin === undefined) etaMin = current?.eta_min_minutes ?? null;
    if (etaMax === undefined) etaMax = current?.eta_max_minutes ?? null;
  }
  if (etaMin != null && etaMax != null && etaMax < etaMin) {
    return NextResponse.json(
      { error: "Tempo máximo menor que o mínimo" },
      { status: 400 }
    );
  }

  if (body.repurchase_enabled !== undefined) {
    patch.repurchase_enabled = body.repurchase_enabled === true;
  }
  if (body.repurchase_type !== undefined) {
    if (!["percent", "fixed"].includes(body.repurchase_type)) {
      return NextResponse.json({ error: "Tipo de desconto inválido" }, { status: 400 });
    }
    patch.repurchase_type = body.repurchase_type;
  }
  const repurchaseValue = optionalNumber(body.repurchase_value);
  if (repurchaseValue !== undefined) {
    const effectiveType = patch.repurchase_type || body.repurchase_type || "percent";
    if (
      repurchaseValue !== null &&
      (Number.isNaN(repurchaseValue) || repurchaseValue <= 0 ||
        (effectiveType === "percent" && repurchaseValue > 100))
    ) {
      return NextResponse.json({ error: "Valor do cupom de recompra inválido" }, { status: 400 });
    }
    patch.repurchase_value = repurchaseValue;
  }
  if (patch.repurchase_enabled === true) {
    const { data: current } = await supabaseAdmin
      .from("store_promotion_settings")
      .select("repurchase_type, repurchase_value")
      .eq("id", 1)
      .maybeSingle();
    const effectiveType = patch.repurchase_type || current?.repurchase_type || "percent";
    const effectiveValue = patch.repurchase_value ?? current?.repurchase_value ?? null;
    if (
      effectiveValue === null || Number(effectiveValue) <= 0 ||
      (effectiveType === "percent" && Number(effectiveValue) > 100)
    ) {
      return NextResponse.json(
        { error: "Informe um valor válido para ligar o cupom de recompra" },
        { status: 400 }
      );
    }
  }
  const validDays = optionalNumber(body.repurchase_valid_days);
  if (validDays !== undefined) {
    if (validDays !== null && (!Number.isInteger(validDays) || validDays <= 0 || validDays > 365)) {
      return NextResponse.json({ error: "Validade do cupom inválida" }, { status: 400 });
    }
    patch.repurchase_valid_days = validDays ?? 30;
  }

  // Gate da loja (Lote C): null = sem gate (não inventa fechamento).
  if (body.is_open !== undefined) {
    patch.is_open = body.is_open === null ? null : body.is_open === true;
  }
  if (body.opening_hours !== undefined) {
    if (
      body.opening_hours !== null &&
      (typeof body.opening_hours !== "object" || Array.isArray(body.opening_hours))
    ) {
      return NextResponse.json({ error: "Horário de funcionamento inválido" }, { status: 400 });
    }
    patch.opening_hours = body.opening_hours;
  }
  const minOrder = optionalNumber(body.min_order_value);
  if (minOrder !== undefined) {
    if (minOrder !== null && (Number.isNaN(minOrder) || minOrder < 0)) {
      return NextResponse.json({ error: "Pedido mínimo inválido" }, { status: 400 });
    }
    patch.min_order_value = minOrder === 0 ? null : minOrder;
  }

  const { error } = await supabaseAdmin
    .from("store_promotion_settings")
    .upsert(patch);
  if (error) {
    logDbError("admin settings save", error);
    return NextResponse.json(
      { error: "Não foi possível salvar agora. Tente novamente." },
      { status: 503 }
    );
  }
  return NextResponse.json({ success: true, ...patch });
}
