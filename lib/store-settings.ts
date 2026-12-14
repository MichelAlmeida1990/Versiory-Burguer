"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Configurações públicas da loja (leitura pública, escrita só admin).
// Se as tabelas/colunas ainda não existirem (migration pendente),
// retorna padrões vazios e a UI simplesmente não mostra os extras.
export interface StoreSettings {
  freeShippingMin: number | null; // reais; null = desligado
  whatsappNumber: string | null;
  etaMinMinutes: number | null;
  etaMaxMinutes: number | null;
}

const EMPTY: StoreSettings = {
  freeShippingMin: null,
  whatsappNumber: null,
  etaMinMinutes: null,
  etaMaxMinutes: null,
};

export async function fetchStoreSettings(): Promise<StoreSettings> {
  try {
    let { data, error } = await supabase
      .from("store_promotion_settings")
      .select("free_shipping_min, whatsapp_number, eta_min_minutes, eta_max_minutes")
      .eq("id", 1)
      .maybeSingle();
    if (error) {
      // RETENCAO_V1 pendente: tenta só a coluna antiga.
      ({ data, error } = await supabase
        .from("store_promotion_settings")
        .select("free_shipping_min")
        .eq("id", 1)
        .maybeSingle());
    }
    if (error || !data) return EMPTY;
    const d: any = data;
    const num = (v: any) =>
      v === null || v === undefined ? null : Number(v);
    return {
      freeShippingMin: num(d.free_shipping_min),
      whatsappNumber: d.whatsapp_number || null,
      etaMinMinutes: num(d.eta_min_minutes),
      etaMaxMinutes: num(d.eta_max_minutes),
    };
  } catch {
    return EMPTY;
  }
}

export function useStoreSettings(): StoreSettings {
  const [settings, setSettings] = useState<StoreSettings>(EMPTY);
  useEffect(() => {
    let alive = true;
    fetchStoreSettings().then((s) => {
      if (alive) setSettings(s);
    });
    return () => {
      alive = false;
    };
  }, []);
  return settings;
}
