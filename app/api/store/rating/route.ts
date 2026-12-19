export const dynamic = 'force-dynamic';

import { NextResponse } from "next/server";
import { fetchStoreRating } from "@/lib/retention-server";

// Nota média da loja a partir de avaliações reais. Sem avaliação,
// average=null e a vitrine não mostra nota (nada inventado).
export async function GET() {
  const rating = await fetchStoreRating();
  return NextResponse.json(rating);
}
