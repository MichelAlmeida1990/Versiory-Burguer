"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { customerAuthService, CustomerProfile } from "@/lib/customer-auth-supabase";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

interface CustomerAuthContextType {
  // Usuário autenticado
  user: User | null;
  profile: CustomerProfile | null;
  loading: boolean;
  error: string | null;

  // Métodos
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string, name: string, phone?: string) => Promise<{ success: boolean; error?: string; hasSession?: boolean }>;
  signOut: () => Promise<void>;
  updateProfile: (data: Partial<CustomerProfile>) => Promise<{ success: boolean; error?: string }>;
  refreshProfile: () => Promise<void>;
}

const CustomerAuthContext = createContext<CustomerAuthContextType | undefined>(undefined);

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const withTimeout = async <T,>(promise: Promise<T>, ms: number) => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<T>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Tempo esgotado ao comunicar com autenticacao"));
      }, ms);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };

  // Inicializar sessão ao montar
  useEffect(() => {
    const initAuth = async () => {
      try {
        // Verificar se há sessão ativa
        const { data: { session } } = await withTimeout(supabase.auth.getSession(), 8000);
        
        if (session?.user) {
          setUser(session.user);
          
          // Carregar perfil
          try {
            const profile = await withTimeout(customerAuthService.getProfile(), 8000);
            if (profile) setProfile(profile);
          } catch (profileError) {
            console.error("Erro ao carregar perfil:", profileError);
            setProfile(null);
          }
        }
      } catch (err) {
        console.error("Erro ao inicializar auth:", err);
        setError("Erro ao carregar sessão");
      } finally {
        setLoading(false);
      }
    };

    initAuth();

    // Inscrever em mudanças de autenticação
    // NUNCA aguardar chamadas Supabase dentro do callback de auth: o
    // supabase-js segura um lock durante o callback e o signIn/signUp
    // nunca resolve (modal preso em "Processando..."). Adiar com setTimeout.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        setUser(session.user);
        if (event === "SIGNED_IN") {
          const uid = session.user.id;
          setTimeout(async () => {
            try {
              const profile = await withTimeout(customerAuthService.getProfile(), 8000);
              setProfile(profile || null);
            } catch (profileError) {
              console.error("Erro ao carregar perfil:", profileError);
              setProfile(null);
            }
            void uid;
          }, 0);
        }
      } else {
        setUser(null);
        setProfile(null);
      }
    });

    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  // Inscrever em atualizações de perfil em tempo real
  useEffect(() => {
    if (!user) return;

    // Inscrever em mudanças na tabela customers
    const subscription = supabase
      .channel(`customers:${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "customers",
          filter: `id=eq.${user.id}`,
        },
        async (payload) => {
          // Atualizar perfil localmente quando mudanças chegam
          const profile = await customerAuthService.getProfile();
          setProfile(profile || null);
        }
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [user]);

  const handleSignIn = async (email: string, password: string) => {
    setError(null);
    const result = await customerAuthService.signIn(email, password);
    
    if (!result.success) {
      setError(result.error || "Erro ao fazer login");
    } else {
      // Carregar usuário e perfil
      try {
        const loadedUser = await withTimeout(customerAuthService.getUser(), 8000);
        if (loadedUser) {
          setUser(loadedUser);
        } else {
          const { data: { session } } = await withTimeout(supabase.auth.getSession(), 8000);
          if (session?.user) setUser(session.user);
        }

        try {
          const profile = await withTimeout(customerAuthService.getProfile(), 8000);
          setProfile(profile || null);
        } catch (profileError) {
          console.error("Erro ao carregar perfil:", profileError);
          setProfile(null);
        }
      } catch (userError) {
        console.error("Erro ao carregar usuario:", userError);
      }
    }
    
    return result;
  };

  const handleSignUp = async (email: string, password: string, name: string, phone?: string) => {
    setError(null);
    const result = await customerAuthService.signUp(email, password, name, phone);
    
    if (!result.success) {
      setError(result.error || "Erro ao criar conta");
    } else if (result.hasSession) {
      // Cadastro já retorna logado: refletir na hora, sem recarregar
      try {
        const { data: { session } } = await withTimeout(supabase.auth.getSession(), 8000);
        if (session?.user) setUser(session.user);
      } catch (err) {
        console.error("Erro ao carregar sessão pós-cadastro:", err);
      }
    }

    return result;
  };

  const handleSignOut = async () => {
    setError(null);
    await customerAuthService.signOut();
    setUser(null);
    setProfile(null);
  };

  const handleUpdateProfile = async (data: Partial<CustomerProfile>) => {
    setError(null);
    const result = await customerAuthService.updateProfile(data);
    
    if (!result.success) {
      setError(result.error || "Erro ao atualizar perfil");
    } else {
      // Atualizar perfil local
      try {
        const updated = await withTimeout(customerAuthService.getProfile(), 8000);
        setProfile(updated || null);
      } catch (profileError) {
        console.error("Erro ao atualizar perfil:", profileError);
      }
    }
    
    return result;
  };

  const refreshProfile = async () => {
    try {
      const profile = await withTimeout(customerAuthService.getProfile(), 8000);
      setProfile(profile || null);
    } catch (err) {
      console.error("Erro ao atualizar perfil:", err);
      setError("Erro ao atualizar perfil");
    }
  };

  const value: CustomerAuthContextType = {
    user,
    profile,
    loading,
    error,
    signIn: handleSignIn,
    signUp: handleSignUp,
    signOut: handleSignOut,
    updateProfile: handleUpdateProfile,
    refreshProfile,
  };

  return (
    <CustomerAuthContext.Provider value={value}>
      {children}
    </CustomerAuthContext.Provider>
  );
}

// Hook para usar o contexto
export function useCustomerAuth() {
  const context = useContext(CustomerAuthContext);
  
  if (!context) {
    throw new Error("useCustomerAuth deve ser usado dentro de CustomerAuthProvider");
  }
  
  return context;
}
