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
  signUp: (email: string, password: string, name: string, phone?: string) => Promise<{ success: boolean; error?: string }>;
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

  // Inicializar sessão ao montar
  useEffect(() => {
    const initAuth = async () => {
      try {
        // Verificar se há sessão ativa
        const { data: { session } } = await supabase.auth.getSession();
        
        if (session?.user) {
          setUser(session.user);
          
          // Carregar perfil
          const profile = await customerAuthService.getProfile();
          if (profile) {
            setProfile(profile);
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
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        setUser(session.user);
        
        // Carregar perfil quando usuário faz login
        if (event === "SIGNED_IN") {
          const profile = await customerAuthService.getProfile();
          setProfile(profile || null);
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
      const user = await customerAuthService.getUser();
      if (user) {
        setUser(user);
        const profile = await customerAuthService.getProfile();
        setProfile(profile || null);
      }
    }
    
    return result;
  };

  const handleSignUp = async (email: string, password: string, name: string, phone?: string) => {
    setError(null);
    const result = await customerAuthService.signUp(email, password, name, phone);
    
    if (!result.success) {
      setError(result.error || "Erro ao criar conta");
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
      const updated = await customerAuthService.getProfile();
      setProfile(updated || null);
    }
    
    return result;
  };

  const refreshProfile = async () => {
    try {
      const profile = await customerAuthService.getProfile();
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
