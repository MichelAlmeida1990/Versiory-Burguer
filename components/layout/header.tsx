"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ShoppingCart, Menu, X, User } from "lucide-react";
import { CartButton } from "@/components/cart/cart-button";
import { useCustomerAuth } from "@/contexts/customer-auth-context";

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user } = useCustomerAuth();

  return (
    <header className="sticky top-0 z-50 w-full bg-white shadow-md">
      <div className="container mx-auto flex h-16 sm:h-20 items-center justify-between px-3 sm:px-4 md:px-6">
        {/* Logo */}
        <Link href="/" className="flex items-center space-x-1.5 sm:space-x-2 md:space-x-3 flex-shrink-0 min-w-0">
          <Image
            src="/images/produtos/logo.jpg"
            alt="Logo"
            width={32}
            height={32}
            className="object-contain sm:w-10 sm:h-10 md:w-[50px] md:h-[50px] flex-shrink-0"
          />
          <span className="text-sm sm:text-lg md:text-2xl font-bold text-red-600 truncate">
            Versiory Delivery
          </span>
        </Link>

        {/* Navigation Desktop */}
        <nav className="hidden md:flex items-center space-x-8">
          <Link
            href="/"
            className="text-gray-700 hover:text-red-600 font-medium transition"
          >
            Início
          </Link>
          <Link
            href="/#cardapio"
            className="text-gray-700 hover:text-red-600 font-medium transition"
          >
            Cardápio
          </Link>
          <Link
            href="/#cardapio"
            className="text-gray-700 hover:text-red-600 font-medium transition"
          >
            Combos
          </Link>
          {user && (
            <Link
              href="/pedidos"
              className="text-gray-700 hover:text-red-600 font-medium transition"
            >
              Meus Pedidos
            </Link>
          )}
          {user && (
            <Link
              href="/perfil"
              className="text-gray-700 hover:text-red-600 font-medium transition flex items-center gap-1"
            >
              <User className="w-4 h-4" />
              Meu Perfil
            </Link>
          )}
        </nav>

        {/* Right Side - Cart and Button */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 md:space-x-4 flex-shrink-0">
          <CartButton />
          <Link
            href="/carrinho"
            className="bg-red-600 hover:bg-red-700 text-white px-2 py-1.5 sm:px-3 sm:py-2 md:px-6 md:py-2 rounded-lg font-bold transition flex items-center gap-1 md:gap-2 text-xs sm:text-sm md:text-base"
          >
            <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5" />
            <span className="hidden sm:inline">Fazer Pedido</span>
          </Link>

          <Link
            href={user ? "/perfil" : "/login"}
            className={`hidden md:flex items-center justify-center w-10 h-10 rounded-full border transition ${user
              ? "bg-red-600 text-white border-red-600"
              : "bg-white text-gray-700 border-gray-300 hover:border-red-300 hover:text-red-600"
            }`}
            title={user ? "Perfil" : "Entrar"}
            aria-label={user ? "Perfil" : "Entrar"}
          >
            <User className="w-5 h-5" />
          </Link>
          
          {/* Mobile Menu Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 text-gray-700 hover:text-red-600 flex-shrink-0"
            aria-label="Menu"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            ) : (
              <Menu className="w-5 h-5 sm:w-6 sm:h-6" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <nav className="md:hidden bg-white border-t border-gray-200">
          <div className="container mx-auto px-4 py-4 space-y-3">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-gray-700 hover:text-red-600 font-medium transition py-2"
            >
              Início
            </Link>
            <Link
              href="/#cardapio"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-gray-700 hover:text-red-600 font-medium transition py-2"
            >
              Cardápio
            </Link>
            <Link
              href="/#cardapio"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-gray-700 hover:text-red-600 font-medium transition py-2"
            >
              Combos
            </Link>
            {user && (
              <Link
                href="/pedidos"
                onClick={() => setMobileMenuOpen(false)}
                className="block text-gray-700 hover:text-red-600 font-medium transition py-2"
              >
                Meus Pedidos
              </Link>
            )}
            <Link
              href={user ? "/perfil" : "/login"}
              onClick={() => setMobileMenuOpen(false)}
              className={`block font-medium transition py-2 flex items-center gap-2 ${user
                ? "text-gray-700 hover:text-red-600"
                : "text-gray-700 hover:text-red-600"
              }`}
            >
              <User className={`w-4 h-4 ${user ? "text-red-600" : "text-gray-600"}`} />
              {user ? "Meu Perfil" : "Entrar"}
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
