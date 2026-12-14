"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Configurações de promoção da loja (leitura pública, escrita só admin).
// Se a tabela ainda não existir (migration pendente), retorna null e a
// UI simplesmente não mostra a barra de frete grátis.
export interface StoreSettings {
  freeShippingMin: number | null; // reais; null = desligado
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  try {
    const { data, error } = await supabase
      .from("store_promotion_settings")
      .select("free_shipping_min")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return { freeShippingMin: null };
    const value = data.free_shipping_min;
    return {
      freeShippingMin:
        value === null || value === undefined ? null : Number(value),
    };
  } catch {
    return { freeShippingMin: null };
  }
}

export function useStoreSettings(): StoreSettings {
  const [settings, setSettings] = useState<StoreSettings>({
    freeShippingMin: null,
  });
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
