"use client";

import { Bike, Store } from "lucide-react";
import { useCartStore } from "@/store/cart-store";

// Toggle entrega/retirada desde o início (home/sacola/checkout).
export function DeliveryToggle({ className = "" }: { className?: string }) {
  const deliveryType = useCartStore((s) => s.deliveryType);
  const setDeliveryType = useCartStore((s) => s.setDeliveryType);
  const base =
    "flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full font-semibold text-sm transition press-feedback";
  return (
    <div
      className={`flex bg-gray-100 rounded-full p-1 ${className}`}
      role="tablist"
      aria-label="Tipo de entrega"
    >
      <button
        type="button"
        role="tab"
        aria-selected={deliveryType === "delivery"}
        onClick={() => setDeliveryType("delivery")}
        className={`${base} ${deliveryType === "delivery" ? "bg-red-600 text-white shadow" : "text-gray-700"}`}
      >
        <Bike className="w-4 h-4" /> Entrega
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={deliveryType === "pickup"}
        onClick={() => setDeliveryType("pickup")}
        className={`${base} ${deliveryType === "pickup" ? "bg-red-600 text-white shadow" : "text-gray-700"}`}
      >
        <Store className="w-4 h-4" /> Retirada
      </button>
    </div>
  );
}
