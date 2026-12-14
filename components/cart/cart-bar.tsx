"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { useCartStore } from "@/store/cart-store";
import { formatCurrency } from "@/lib/utils";

// Rotas onde a barra não faz sentido: o cliente já está na sacola/checkout
// ou é área interna (admin/cozinha/entregas).
const HIDDEN_PREFIXES = ["/carrinho", "/checkout", "/admin", "/cozinha", "/entregas", "/historico"];

/**
 * Barra fixa de sacola no rodapé (mobile): aparece assim que o 1º item
 * entra, com quantidade e total — padrão iFood/Anota AI.
 */
export function CartBar() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const items = useCartStore((state) => state.items);
  const getTotal = useCartStore((state) => state.getTotal);

  useEffect(() => {
    setMounted(true);
  }, []);

  const itemCount = items.reduce((count, item) => count + item.quantity, 0);
  const hidden = HIDDEN_PREFIXES.some((prefix) => pathname?.startsWith(prefix));

  if (!mounted || itemCount === 0 || hidden) {
    return null;
  }

  return (
    <>
      {/* Espaço no fim da página para a barra não cobrir o conteúdo */}
      <div className="h-20 md:hidden" aria-hidden="true" />
      <div className="fixed bottom-0 inset-x-0 z-40 md:hidden px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-white via-white/95 to-transparent">
        <Link
          href="/carrinho"
          className="press-feedback flex items-center justify-between gap-3 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white rounded-xl px-4 py-3.5 shadow-lg font-bold transition"
          aria-label={`Ver sacola com ${itemCount} ${itemCount === 1 ? "item" : "itens"}, total ${formatCurrency(getTotal())}`}
        >
          <span className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5" />
            Ver sacola
            <span
              key={itemCount}
              className="animate-badge-bounce bg-white text-red-600 text-xs font-bold rounded-full min-w-5 h-5 px-1 grid place-items-center"
            >
              {itemCount}
            </span>
          </span>
          <span>{formatCurrency(getTotal())}</span>
        </Link>
      </div>
    </>
  );
}
