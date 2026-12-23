import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase-server";
import { sanitizeIncidentText } from "@/lib/incident-log";

export const dynamic = "force-dynamic";

const TYPES = ["incidente", "implantacao", "ajuste", "correcao"];
const STATUSES = ["open", "fixed", "ignored"];

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  const { data, error } = await supabaseAdmin
    .from("incidents")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ error: "Falha ao listar" }, { status: 503 });
  return NextResponse.json({ incidents: data || [] });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => ({}));
  if (!TYPES.includes(body?.type) || !String(body?.message || "").trim()) {
    return NextResponse.json({ error: "type e message obrigatorios" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("incidents")
    .insert({
      type: body.type,
      status: STATUSES.includes(body.status) ? body.status : "open",
      source: sanitizeIncidentText(body.source || "manual", 80),
      message: sanitizeIncidentText(body.message),
      cause: body.cause ? sanitizeIncidentText(body.cause) : null,
      fix: body.fix ? sanitizeIncidentText(body.fix) : null,
      pr: body.pr ? sanitizeIncidentText(body.pr, 40) : null,
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: "Falha ao gravar" }, { status: 503 });
  return NextResponse.json({ incident: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => ({}));
  if (!body?.id || !STATUSES.includes(body?.status)) {
    return NextResponse.json({ error: "id e status validos obrigatorios" }, { status: 400 });
  }
  const patch: Record<string, unknown> = {
    status: body.status,
    updated_at: new Date().toISOString(),
  };
  if (body.cause !== undefined) patch.cause = sanitizeIncidentText(body.cause);
  if (body.fix !== undefined) patch.fix = sanitizeIncidentText(body.fix);
  if (body.pr !== undefined) patch.pr = sanitizeIncidentText(body.pr, 40);
  const { data, error } = await supabaseAdmin
    .from("incidents")
    .update(patch)
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: "Falha ao atualizar" }, { status: 503 });
  return NextResponse.json({ incident: data });
}
