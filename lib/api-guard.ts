import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-server";
import {
  clientIp,
  MemoryRateLimiter,
  RATE_LIMITS,
} from "@/lib/rate-limit";

// Contador distribuído no Postgres (RPC hit_api_rate_limit, só
// service_role): vale entre instâncias serverless. IP nunca é
// gravado cru — só o hash. Se a RPC falhar (migration pendente),
// cai para o limitador em memória da instância (nunca fail-open total).
const memory = new MemoryRateLimiter();

export async function enforceRateLimit(
  request: Request,
  bucket: keyof typeof RATE_LIMITS
): Promise<NextResponse | null> {
  const rule = RATE_LIMITS[bucket];
  const ipHash = createHash("sha256").update(clientIp(request.headers)).digest("hex");
  const key = `${bucket}:${ipHash}`;
  let allowed: boolean;
  try {
    const { data, error } = await supabaseAdmin.rpc("hit_api_rate_limit", {
      p_key: key,
      p_limit: rule.limit,
      p_window_seconds: rule.windowSeconds,
    });
    if (error) throw error;
    allowed = data === true;
  } catch {
    allowed = memory.hit(key, rule);
  }
  if (allowed) return null;
  return NextResponse.json(
    { error: "Muitas tentativas. Aguarde um instante e tente novamente." },
    { status: 429, headers: { "Retry-After": String(rule.windowSeconds) } }
  );
}
