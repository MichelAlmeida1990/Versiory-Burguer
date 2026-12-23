export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/api-guard";
import { fetchStoreRating } from "@/lib/retention-server";

// Nota média da loja a partir de avaliações reais. Sem avaliação,
// average=null e a vitrine não mostra nota (nada inventado).
export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, "store:rating");
  if (limited) return limited;
  const rating = await fetchStoreRating();
  return NextResponse.json(rating);
}
