"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { useCartStore } from "@/store/cart-store";
import { CustomerAuthModal } from "@/components/auth/customer-auth-modal";
import { useCustomerAuth } from "@/contexts/customer-auth-context";

export function CartButton() {
  const [mounted, setMounted] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const router = useRouter();
  const { user } = useCustomerAuth();
  const items = useCartStore((state) => state.items);
  const itemCount = items.reduce((count, item) => count + item.quantity, 0);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleCartClick = () => {
    if (!user) {
      setShowAuthModal(true);
    } else {
      router.push('/carrinho');
    }
  };

  const handleAuthSuccess = () => {
    setShowAuthModal(false);
    // Após login, vai direto para o carrinho
    router.push('/carrinho');
  };

  return (
    <>
      <button
        onClick={handleCartClick}
        className="relative inline-flex items-center justify-center w-11 h-11 hover:bg-gray-100 rounded-lg transition"
        aria-label="Abrir sacola"
      >
        <ShoppingCart className="w-6 h-6 text-gray-700" />
        {mounted && itemCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
            {itemCount}
          </span>
        )}
      </button>

      {/* Customer Auth Modal */}
      <CustomerAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </>
  );
}

