import { supabaseAdmin } from "./supabase-server";

// Log proprio (lote D): incidentes/implantacoes/ajustes/correcoes.
// Tabela public.incidents, RLS sem policy publica; so service_role.
// recordIncident e best-effort: nunca derruba o fluxo que chamou.
export type IncidentType = "incidente" | "implantacao" | "ajuste" | "correcao";
export type IncidentStatus = "open" | "fixed" | "ignored";

export function sanitizeIncidentText(value: unknown, max = 500): string {
  return String(value ?? "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/\b\d{11,}\b/g, "[numero]")
    .replace(/(Bearer|token|secret|password|senha)\s*[:=]?\s*\S+/gi, "$1 [redigido]")
    .slice(0, max);
}

export async function recordIncident(input: {
  type?: IncidentType;
  status?: IncidentStatus;
  source: string;
  message: string;
  cause?: string;
  fix?: string;
  pr?: string;
  context?: Record<string, unknown>;
}): Promise<void> {
  try {
    await supabaseAdmin.from("incidents").insert({
      type: input.type || "incidente",
      status: input.status || "open",
      source: sanitizeIncidentText(input.source, 80),
      message: sanitizeIncidentText(input.message),
      cause: input.cause ? sanitizeIncidentText(input.cause) : null,
      fix: input.fix ? sanitizeIncidentText(input.fix) : null,
      pr: input.pr ? sanitizeIncidentText(input.pr, 40) : null,
      context: input.context || {},
    });
  } catch {
    // Log nao pode quebrar checkout/webhook.
  }
}
