"use client";

import { Bike, PartyPopper } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { useStoreSettings } from "@/lib/store-settings";
import { useCartStore } from "@/store/cart-store";

// Barra "faltam R$ X para frete grátis" — só exibição; quem decide a
// taxa é o servidor (lib/order-pricing). Some quando a loja não
// configurou a regra ou o cliente escolheu retirada.
export function FreeShippingBar({ subtotal }: { subtotal: number }) {
  const { freeShippingMin } = useStoreSettings();
  const deliveryType = useCartStore((s) => s.deliveryType);
  if (!freeShippingMin || deliveryType !== "delivery") return null;

  const missing = freeShippingMin - subtotal;
  const progress = Math.min(100, (subtotal / freeShippingMin) * 100);
  return (
    <div className="bg-green-50 border border-green-200 rounded-lg px-3 py-2.5">
      <p className="text-sm font-medium text-green-800 flex items-center gap-1.5">
        {missing > 0 ? (
          <>
            <Bike className="w-4 h-4 flex-shrink-0" />
            Faltam {formatCurrency(missing)} para frete grátis
          </>
        ) : (
          <>
            <PartyPopper className="w-4 h-4 flex-shrink-0" />
            Você ganhou frete grátis!
          </>
        )}
      </p>
      <div className="mt-2 h-2 bg-green-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-green-500 rounded-full transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
