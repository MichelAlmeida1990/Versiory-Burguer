"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Atalho flutuante para o painel — visível SOMENTE com sessão admin ativa
 * (cliente final não vê botão "Admin" cobrindo o cardápio).
 * A sessão admin é isolada (sessionStorage "sb-admin-auth-token"),
 * separada da sessão do cliente.
 */
export function AdminFloatingButton() {
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let mounted = true;

    supabaseAdmin.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) setIsAdmin(Boolean(data.session?.user));
      })
      .catch(() => {
        if (mounted) setIsAdmin(false);
      });

    const {
      data: { subscription },
    } = supabaseAdmin.auth.onAuthStateChange((_event, session) => {
      if (mounted) setIsAdmin(Boolean(session?.user));
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Dentro do próprio painel o atalho é redundante.
  if (!isAdmin || pathname?.startsWith("/admin")) {
    return null;
  }

  return (
    <div className="fixed bottom-24 md:bottom-4 right-4 z-50">
      <Link
        href="/admin"
        className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 text-sm font-medium"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
        Admin
      </Link>
    </div>
  );
}
