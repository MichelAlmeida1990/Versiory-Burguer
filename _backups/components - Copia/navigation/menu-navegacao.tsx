"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, ChefHat, Package, Clock, History, Settings } from "lucide-react";

export function MenuNavegacao() {
  const pathname = usePathname();

  const itensMenu = [
    {
      nome: "Cardápio",
      href: "/",
      icone: Home,
      descricao: "Ver produtos"
    },
    {
      nome: "Cozinha",
      href: "/cozinha",
      icone: ChefHat,
      descricao: "Preparar pedidos"
    },
    {
      nome: "Entregas",
      href: "/entregas",
      icone: Package,
      descricao: "Gerenciar entregas"
    },
    {
      nome: "Histórico",
      href: "/historico",
      icone: History,
      descricao: "Ver pedidos finalizados"
    },
    {
      nome: "Admin",
      href: "/admin",
      icone: Settings,
      descricao: "Painel administrativo"
    }
  ];

  const estaAtivo = (href: string) => {
    if (href === "/") {
      return pathname === "/";
    }
    return pathname.startsWith(href);
  };

  return (
    <nav className="bg-gray-900 border-b border-gray-800 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-3 md:px-4">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-red-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-lg">R</span>
            </div>
            <span className="text-white font-bold text-lg">Versiory Burguer</span>
          </div>

          {/* Menu Desktop */}
          <div className="hidden md:flex items-center gap-1">
            {itensMenu.map((item) => {
              const Icone = item.icone;
              const ativo = estaAtivo(item.href);
              
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all duration-200 ${
                    ativo
                      ? "bg-red-600 text-white"
                      : "text-gray-400 hover:text-white hover:bg-gray-800"
                  }`}
                  title={item.descricao}
                >
                  <Icone className="w-4 h-4" />
                  <span className="text-sm font-medium">{item.nome}</span>
                </Link>
              );
            })}
          </div>

          {/* Menu Mobile */}
          <div className="md:hidden">
            <div className="flex items-center gap-1">
              {itensMenu.map((item) => {
                const Icone = item.icone;
                const ativo = estaAtivo(item.href);
                
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center justify-center w-10 h-10 rounded-lg transition-all duration-200 ${
                      ativo
                        ? "bg-red-600 text-white"
                        : "text-gray-400 hover:text-white hover:bg-gray-800"
                    }`}
                    title={item.nome}
                  >
                    <Icone className="w-5 h-5" />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
