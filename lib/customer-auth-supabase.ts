// ============================================
// AUTENTICAÇÃO DE CLIENTE COM SUPABASE
// ============================================
// Sistema de autenticação para clientes usando Supabase Auth + RLS
// Replaces: customer-auth.ts (localStorage)

import { supabase } from "@/lib/supabase";
import { User } from "@supabase/supabase-js";

export interface CustomerProfile {
  id: string;
  email: string;
  name: string;
  phone?: string;
  avatar_url?: string;
  created_at: string;
  updated_at: string;
  last_login?: string;
  is_active: boolean;
}

export interface CustomerAuthService {
  // Autenticação
  signUp: (email: string, password: string, name: string, phone?: string) => Promise<{ success: boolean; error?: string; hasSession?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  
  // Sessão
  getUser: () => Promise<User | null>;
  isAuthenticated: () => Promise<boolean>;
  
  // Perfil
  getProfile: () => Promise<CustomerProfile | null>;
  updateProfile: (profile: Partial<CustomerProfile>) => Promise<{ success: boolean; error?: string }>;
  
  // Auditoria
  logAction: (action: string, description?: string) => Promise<void>;
}

/**
 * Serviço de autenticação para clientes
 * Usa Supabase Auth + RLS para segurança
 */
export const customerAuthService: CustomerAuthService = {
  /**
   * Criar nova conta de cliente
   */
  signUp: async (email: string, password: string, name: string, phone?: string) => {
    try {
      // Validação básica
      if (!email?.trim()) {
        return { success: false, error: "E-mail é obrigatório" };
      }
      if (!password || password.length < 6) {
        return { success: false, error: "Senha deve ter no mínimo 6 caracteres" };
      }
      if (!name?.trim()) {
        return { success: false, error: "Nome é obrigatório" };
      }

      // Validar formato de email
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return { success: false, error: "E-mail inválido" };
      }

      // Criar conta no Supabase Auth
      const { data, error } = await supabase.auth.signUp({
        email: email.toLowerCase().trim(),
        password,
        options: {
          data: {
            name: name.trim(),
            phone: phone?.trim() || null,
          },
          emailRedirectTo: `${typeof window !== "undefined" ? window.location.origin : ""}/auth/callback`,
        },
      });

      if (error) {
        // Tratamento de erros comuns
        if (error.message.includes("already registered")) {
          return { success: false, error: "Este e-mail já está registrado" };
        }
        return { success: false, error: error.message || "Erro ao criar conta" };
      }

      if (!data.user) {
        return { success: false, error: "Erro ao criar conta" };
      }

      // Auditoria nunca bloqueia o cadastro (fire-and-forget)
      void customerAuthService.logAction("sign_up", `Cliente cadastrado: ${email}`);

      return { success: true, hasSession: !!data.session };
    } catch (error) {
      console.error("Erro no signUp:", error);
      return { success: false, error: "Erro ao criar conta" };
    }
  },

  /**
   * Fazer login com e-mail e senha
   */
  signIn: async (email: string, password: string) => {
    try {
      // Validação básica
      if (!email?.trim()) {
        return { success: false, error: "E-mail é obrigatório" };
      }
      if (!password) {
        return { success: false, error: "Senha é obrigatória" };
      }

      // Fazer login no Supabase Auth
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.toLowerCase().trim(),
        password,
      });

      if (error) {
        // Tratamento de erros comuns
        if (error.message.includes("Invalid login")) {
          return { success: false, error: "E-mail ou senha incorretos" };
        }
        if (error.message.includes("Email not confirmed")) {
          return { success: false, error: "Confirme seu e-mail antes de fazer login" };
        }
        return { success: false, error: error.message || "Erro ao fazer login" };
      }

      if (!data.user) {
        return { success: false, error: "Erro ao fazer login" };
      }

      // Auditoria nunca bloqueia o login (fire-and-forget)
      void customerAuthService.logAction("sign_in", `Cliente fez login: ${email}`);

      return { success: true };
    } catch (error) {
      console.error("Erro no signIn:", error);
      return { success: false, error: "Erro ao fazer login" };
    }
  },

  /**
   * Fazer logout
   */
  signOut: async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (user) {
        // Log de auditoria
        await customerAuthService.logAction("sign_out", `Cliente fez logout`);
      }

      // Fazer logout no Supabase
      await supabase.auth.signOut();

      // Limpar localStorage (por segurança)
      if (typeof window !== "undefined") {
        localStorage.removeItem("customerAuth");
        localStorage.removeItem("customerProfile");
      }
    } catch (error) {
      console.error("Erro no signOut:", error);
    }
  },

  /**
   * Obter usuário autenticado
   */
  getUser: async () => {
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      
      if (error || !user) {
        return null;
      }

      return user;
    } catch (error) {
      console.error("Erro ao obter usuário:", error);
      return null;
    }
  },

  /**
   * Verificar se usuário está autenticado
   */
  isAuthenticated: async () => {
    try {
      const user = await customerAuthService.getUser();
      return !!user;
    } catch {
      return false;
    }
  },

  /**
   * Obter perfil do cliente (dados da tabela customers)
   */
  getProfile: async () => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return null;
      }

      // Buscar perfil na tabela customers (RLS garante que só vê seus próprios dados)
      const { data, error } = await supabase
        .from("customers")
        .select("id, email, name, phone, document_id, created_at, updated_at, is_active")
        .eq("id", user.id)
        .single();

      if (error || !data) {
        // Tentar criar perfil minimo se nao existir
        const fallbackName =
          (user.user_metadata && (user.user_metadata as any).name) ||
          user.email?.split("@")[0] ||
          "Cliente";

        const { error: upsertError } = await supabase
          .from("customers")
          .upsert({
            id: user.id,
            email: user.email,
            name: fallbackName,
            phone: (user.user_metadata as any)?.phone || null,
            is_active: true,
          })
          .eq("id", user.id);

        if (upsertError) {
          console.error("Erro ao criar perfil:", upsertError);
          return null;
        }

        const { data: createdProfile, error: reloadError } = await supabase
          .from("customers")
          .select("id, email, name, phone, document_id, created_at, updated_at, is_active")
          .eq("id", user.id)
          .single();

        if (reloadError || !createdProfile) {
          console.error("Erro ao recarregar perfil:", reloadError);
          return null;
        }

        return createdProfile as CustomerProfile;
      }

      return data as CustomerProfile;
    } catch (error) {
      console.error("Erro ao obter perfil:", error);
      return null;
    }
  },

  /**
   * Atualizar perfil do cliente
   */
  updateProfile: async (profile: Partial<CustomerProfile>) => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return { success: false, error: "Usuário não autenticado" };
      }

      // Validações
      if (profile.email && profile.email !== user.email) {
        return { success: false, error: "Não é possível alterar o e-mail" };
      }

      if (profile.phone) {
        // Validação básica de telefone
        if (!/^\d+$/.test(profile.phone.replace(/\D/g, ""))) {
          return { success: false, error: "Telefone inválido" };
        }
      }

      // Atualizar na tabela customers (RLS garante que só atualiza seus próprios dados)
      const { error } = await supabase
        .from("customers")
        .update({
          name: profile.name,
          phone: profile.phone,
          avatar_url: profile.avatar_url,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);

      if (error) {
        console.error("Erro ao atualizar perfil:", error);
        return { success: false, error: "Erro ao atualizar perfil" };
      }

      // Log de auditoria
      await customerAuthService.logAction("update_profile", "Cliente atualizou seu perfil");

      return { success: true };
    } catch (error) {
      console.error("Erro ao atualizar perfil:", error);
      return { success: false, error: "Erro ao atualizar perfil" };
    }
  },

  /**
   * Registrar ação na auditoria
   */
  logAction: async (action: string, description?: string) => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return;
      }

      // Obter IP e User Agent (opcional)
      let userAgent = undefined;
      let ipAddress = undefined;

      if (typeof window !== "undefined") {
        userAgent = navigator.userAgent;
        // Nota: IP vem do servidor, não é possível obter no cliente por segurança
      }

      // Inserir na tabela customer_audit com teto de 3s: auditoria jamais
      // pode travar login/cadastro se a rede ou a RLS demorarem.
      await Promise.race([
        supabase.from("customer_audit").insert({
          customer_id: user.id,
          action,
          description,
          user_agent: userAgent,
          ip_address: ipAddress,
        }),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    } catch (error) {
      // Falha silenciosa para não quebrar a experiência do usuário
      console.error("Erro ao registrar auditoria:", error);
    }
  },
};

/**
 * Hook para usar autenticação do cliente
 */
export function useCustomerAuth() {
  return customerAuthService;
}

// ============================================
// MIGRANDO DE localStorage PARA SUPABASE
// ============================================

/**
 * Função auxiliar para migrar dados do localStorage para Supabase
 * Execute uma vez após fazer signup/login
 */
export async function migrateFromLocalStorage() {
  try {
    const user = await customerAuthService.getUser();
    if (!user) return;

    // Tentar buscar dados do localStorage (sistema antigo)
    const oldProfile = typeof window !== "undefined" 
      ? localStorage.getItem("customer_user")
      : null;

    if (oldProfile) {
      const parsed = JSON.parse(oldProfile);
      
      // Atualizar perfil no Supabase com dados antigos
      await customerAuthService.updateProfile({
        name: parsed.name,
        phone: parsed.phone,
      });

      // Limpar localStorage
      localStorage.removeItem("customer_user");
    }
  } catch (error) {
    console.error("Erro ao migrar dados:", error);
  }
}
