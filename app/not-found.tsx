"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Home, ArrowLeft, Search } from "lucide-react";

export default function NotFound() {
  useEffect(() => {
    // Redirecionar automaticamente após 10 segundos
    const timer = setTimeout(() => {
      window.location.href = "/";
    }, 10000);

    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center">
        {/* Ícone 404 */}
        <div className="mb-8">
          <div className="relative inline-block">
            <div className="text-9xl font-bold text-red-600 opacity-20">404</div>
            <div className="absolute inset-0 flex items-center justify-center">
              <Search className="w-16 h-16 text-red-600" />
            </div>
          </div>
        </div>

        {/* Mensagens */}
        <h1 className="text-2xl md:text-3xl font-bold mb-4">
          Página Não Encontrada
        </h1>
        
        <p className="text-gray-400 mb-8">
          Ops! A página que você está procurando não existe ou foi movida.
        </p>

        {/* Informações úteis */}
        <div className="bg-gray-900 rounded-lg p-4 mb-8 border border-gray-800">
          <h2 className="text-sm font-semibold text-yellow-400 mb-2">
            Páginas Disponíveis:
          </h2>
          <div className="space-y-2 text-left">
            <Link 
              href="/" 
              className="flex items-center gap-2 text-gray-300 hover:text-white transition p-2 rounded hover:bg-gray-800"
            >
              <Home className="w-4 h-4" />
              🏠 Cardápio - Ver produtos e fazer pedidos
            </Link>
            <Link 
              href="/admin" 
              className="flex items-center gap-2 text-gray-300 hover:text-white transition p-2 rounded hover:bg-gray-800"
            >
              <Home className="w-4 h-4" />
              👨‍💼 Admin - Painel administrativo completo
            </Link>
            <Link 
              href="/cozinha" 
              className="flex items-center gap-2 text-gray-300 hover:text-white transition p-2 rounded hover:bg-gray-800"
            >
              <Home className="w-4 h-4" />
              👨‍🍳 Cozinha - Preparar pedidos
            </Link>
          </div>
        </div>

        {/* Botões de ação */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link
            href="/"
            className="flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 px-6 py-3 rounded-lg font-bold transition"
          >
            <Home className="w-4 h-4" />
            Voltar ao Início
          </Link>
          
          <button
            onClick={() => window.history.back()}
            className="flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 px-6 py-3 rounded-lg font-bold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
        </div>

        {/* Contador regressivo */}
        <div className="mt-8 text-xs text-gray-500">
          Redirecionando automaticamente em <span id="countdown">10</span> segundos...
        </div>
      </div>

      {/* Script para contador */}
      <script dangerouslySetInnerHTML={{
        __html: `
          let count = 10;
          const countdown = document.getElementById('countdown');
          const timer = setInterval(() => {
            count--;
            if (countdown) countdown.textContent = count;
            if (count <= 0) {
              clearInterval(timer);
            }
          }, 1000);
        `
      }} />
    </div>
  );
}
