"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { User } from "@supabase/supabase-js";

interface AuthGuardProps {
  children: React.ReactNode;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const subscriptionRef = useRef<any>(null);
  const hasCheckedRef = useRef(false);

  const redirectToLogin = useCallback(() => {
    if (pathname !== "/admin/login") {
      router.replace("/admin/login");
    }
  }, [pathname, router]);

  // Só admin passa: sessão + user_profiles.role === 'admin'.
  // Qualquer falha (sem perfil, sem cargo, tabela ausente) fecha o acesso.
  const verifyAdmin = useCallback(async (userId: string) => {
    const { data: profile, error } = await supabase
      .from("user_profiles")
      .select("role")
      .eq("id", userId)
      .single();

    if (error || !profile || profile.role !== "admin") {
      return false;
    }
    return true;
  }, []);

  useEffect(() => {
    let mounted = true;

    // Verificar sessão atual (apenas uma vez)
    const checkSession = async () => {
      if (hasCheckedRef.current) return;
      hasCheckedRef.current = true;

      try {
        const { data: { session }, error } = await supabase.auth.getSession();

        if (!mounted) return;

        if (error) {
          console.error("❌ Erro ao verificar sessão:", error);
          setLoading(false);
          redirectToLogin();
          return;
        }

        if (session?.user) {
          const isAdmin = await verifyAdmin(session.user.id);
          if (!mounted) return;
          if (isAdmin) {
            setUser(session.user);
          } else {
            setDenied(true);
          }
          setLoading(false);
        } else {
          setLoading(false);
          redirectToLogin();
        }
      } catch (error) {
        console.error("❌ Erro ao verificar sessão:", error);
        if (mounted) {
          setLoading(false);
          redirectToLogin();
        }
      }
    };

    // Verificar sessão imediatamente
    checkSession();

    // Escutar mudanças de autenticação (apenas uma vez)
    if (!subscriptionRef.current) {
      subscriptionRef.current = supabase.auth.onAuthStateChange((event, session) => {
        if (!mounted) return;

        // Tratar evento inicial
        if (event === 'INITIAL_SESSION') {
          if (session?.user) {
            verifyAdmin(session.user.id).then((isAdmin) => {
              if (!mounted) return;
              if (isAdmin) {
                setUser(session.user);
              } else {
                setDenied(true);
              }
              setLoading(false);
            });
          } else {
            setUser(null);
            setLoading(false);
            redirectToLogin();
          }
          return;
        }

        // Tratar outros eventos (SIGNED_IN, SIGNED_OUT, etc)
        if (session?.user) {
          verifyAdmin(session.user.id).then((isAdmin) => {
            if (!mounted) return;
            if (isAdmin) {
              setUser(session.user);
            } else {
              setUser(null);
              setDenied(true);
            }
            setLoading(false);
          });
        } else {
          setUser(null);
          setDenied(false);
          setLoading(false);
          redirectToLogin();
        }
      });
    }

    return () => {
      mounted = false;
    };
  }, [pathname, router, redirectToLogin, verifyAdmin]);

  // Limpar subscription quando componente desmontar
  useEffect(() => {
    return () => {
      if (subscriptionRef.current?.data?.subscription) {
        subscriptionRef.current.data.subscription.unsubscribe();
        subscriptionRef.current = null;
      }
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-yellow mx-auto mb-4"></div>
          <p>Verificando autenticação...</p>
        </div>
      </div>
    );
  }

  if (denied) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center max-w-sm px-6">
          <p className="text-2xl font-bold mb-2">Acesso restrito</p>
          <p className="text-white/70 mb-6">
            Esta área é exclusiva para administradores. Sua conta não tem
            permissão para acessá-la.
          </p>
          <button
            onClick={() => router.replace("/admin/login")}
            className="bg-primary-yellow text-black font-bold px-6 py-2 rounded-lg"
          >
            Voltar para o login
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return null; // Redirecionamento já foi feito
  }

  return <>{children}</>;
}
