import { supabaseAdmin } from "@/lib/supabase-server";
import type { StoreGateConfig } from "@/lib/store-gate";

// Config do gate: store_promotion_settings (linha id=1, colunas do
// Lote C) + delivery_areas ativas. premises/restaurant_settings
// legadas entram como fallback de is_open/horário se tiverem linha.
// Qualquer erro de leitura degrada para "sem gate" — nunca fecha a
// loja por falha de config (dado ausente não é loja fechada).
export async function fetchStoreGateConfig(): Promise<StoreGateConfig> {
  const config: StoreGateConfig = {
    isOpen: null,
    openingHours: null,
    minOrderCents: null,
    deliveryAreas: [],
  };
  try {
    const { data } = await supabaseAdmin
      .from("store_promotion_settings")
      .select("is_open, opening_hours, min_order_value")
      .eq("id", 1)
      .maybeSingle();
    if (data) {
      config.isOpen = data.is_open ?? null;
      config.openingHours = data.opening_hours ?? null;
      config.minOrderCents =
        data.min_order_value === null || data.min_order_value === undefined
          ? null
          : Math.round(Number(data.min_order_value) * 100);
    }
  } catch {
    // colunas do Lote C ainda não aplicadas: sem gate de loja
  }
  if (config.isOpen === null && !config.openingHours) {
    for (const table of ["premises_settings", "restaurant_settings"]) {
      try {
        const { data } = await supabaseAdmin
          .from(table)
          .select("is_open, opening_hours")
          .limit(1)
          .maybeSingle();
        if (data) {
          config.isOpen = data.is_open ?? null;
          config.openingHours = data.opening_hours ?? null;
          break;
        }
      } catch {
        // tabela legada indisponível: segue sem gate
      }
    }
  }
  try {
    const { data } = await supabaseAdmin
      .from("delivery_areas")
      .select("city, neighborhood")
      .eq("active", true)
      .limit(500);
    config.deliveryAreas = data || [];
  } catch {
    config.deliveryAreas = [];
  }
  return config;
}
