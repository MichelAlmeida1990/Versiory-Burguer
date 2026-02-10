// ============================================
// SERVIÇO DE ENDEREÇOS DO CLIENTE
// ============================================
// Gerencia endereços de entrega com RLS

import { supabase } from "@/lib/supabase";
import { customerAuthService } from "@/lib/customer-auth-supabase";

export interface CustomerAddress {
  id: string;
  customer_id: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  latitude?: number;
  longitude?: number;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateAddressInput {
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  latitude?: number;
  longitude?: number;
  is_default?: boolean;
}

export const customerAddressService = {
  /**
   * Obter todos os endereços do cliente
   */
  getAddresses: async (): Promise<CustomerAddress[]> => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return [];
      }

      const { data, error } = await supabase
        .from("customer_addresses")
        .select("*")
        .eq("customer_id", user.id)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Erro ao buscar endereços:", error);
        return [];
      }

      return (data as CustomerAddress[]) || [];
    } catch (error) {
      console.error("Erro ao obter endereços:", error);
      return [];
    }
  },

  /**
   * Obter endereço padrão
   */
  getDefaultAddress: async (): Promise<CustomerAddress | null> => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return null;
      }

      const { data, error } = await supabase
        .from("customer_addresses")
        .select("*")
        .eq("customer_id", user.id)
        .eq("is_default", true)
        .single();

      if (error && error.code !== "PGRST116") {
        // PGRST116 = no rows found
        console.error("Erro ao buscar endereço padrão:", error);
      }

      return (data as CustomerAddress) || null;
    } catch (error) {
      console.error("Erro ao obter endereço padrão:", error);
      return null;
    }
  },

  /**
   * Obter endereço por ID
   */
  getAddressById: async (addressId: string): Promise<CustomerAddress | null> => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return null;
      }

      const { data, error } = await supabase
        .from("customer_addresses")
        .select("*")
        .eq("id", addressId)
        .eq("customer_id", user.id)
        .single();

      if (error && error.code !== "PGRST116") {
        console.error("Erro ao buscar endereço:", error);
      }

      return (data as CustomerAddress) || null;
    } catch (error) {
      console.error("Erro ao obter endereço:", error);
      return null;
    }
  },

  /**
   * Criar novo endereço
   */
  createAddress: async (input: CreateAddressInput): Promise<{ success: boolean; data?: CustomerAddress; error?: string }> => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return { success: false, error: "Usuário não autenticado" };
      }

      // Validações
      if (!input.street?.trim()) {
        return { success: false, error: "Rua é obrigatória" };
      }
      if (!input.number?.trim()) {
        return { success: false, error: "Número é obrigatório" };
      }
      if (!input.neighborhood?.trim()) {
        return { success: false, error: "Bairro é obrigatório" };
      }
      if (!input.city?.trim()) {
        return { success: false, error: "Cidade é obrigatória" };
      }
      if (!input.state?.trim() || input.state.length !== 2) {
        return { success: false, error: "UF deve ter 2 caracteres" };
      }
      if (!input.zipCode?.trim()) {
        return { success: false, error: "CEP é obrigatório" };
      }

      // Se é o primeiro endereço ou marcado como padrão, remover is_default dos outros
      if (input.is_default) {
        await supabase
          .from("customer_addresses")
          .update({ is_default: false })
          .eq("customer_id", user.id);
      }

      // Criar endereço
      const { data, error } = await supabase
        .from("customer_addresses")
        .insert({
          customer_id: user.id,
          street: input.street.trim(),
          number: input.number.trim(),
          complement: input.complement?.trim() || null,
          neighborhood: input.neighborhood.trim(),
          city: input.city.trim(),
          state: input.state.toUpperCase(),
          zipCode: input.zipCode.trim(),
          latitude: input.latitude || null,
          longitude: input.longitude || null,
          is_default: input.is_default || false,
        })
        .select()
        .single();

      if (error) {
        console.error("Erro ao criar endereço:", error);
        return { success: false, error: "Erro ao criar endereço" };
      }

      // Log de auditoria
      await customerAuthService.logAction("add_address", `Novo endereço adicionado: ${input.street}, ${input.number}`);

      return { success: true, data: data as CustomerAddress };
    } catch (error) {
      console.error("Erro ao criar endereço:", error);
      return { success: false, error: "Erro ao criar endereço" };
    }
  },

  /**
   * Atualizar endereço
   */
  updateAddress: async (addressId: string, input: Partial<CreateAddressInput>): Promise<{ success: boolean; data?: CustomerAddress; error?: string }> => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return { success: false, error: "Usuário não autenticado" };
      }

      // Verificar se endereço pertence ao usuário
      const existing = await customerAddressService.getAddressById(addressId);
      if (!existing) {
        return { success: false, error: "Endereço não encontrado" };
      }

      // Preparar dados para atualizar
      const updateData: any = {
        updated_at: new Date().toISOString(),
      };

      if (input.street) updateData.street = input.street.trim();
      if (input.number) updateData.number = input.number.trim();
      if (input.complement !== undefined) updateData.complement = input.complement?.trim() || null;
      if (input.neighborhood) updateData.neighborhood = input.neighborhood.trim();
      if (input.city) updateData.city = input.city.trim();
      if (input.state) updateData.state = input.state.toUpperCase();
      if (input.zipCode) updateData.zipCode = input.zipCode.trim();
      if (input.latitude !== undefined) updateData.latitude = input.latitude || null;
      if (input.longitude !== undefined) updateData.longitude = input.longitude || null;
      if (input.is_default) updateData.is_default = input.is_default;

      // Se marcando como padrão, remover is_default dos outros
      if (input.is_default) {
        await supabase
          .from("customer_addresses")
          .update({ is_default: false })
          .eq("customer_id", user.id)
          .neq("id", addressId);
      }

      // Atualizar
      const { data, error } = await supabase
        .from("customer_addresses")
        .update(updateData)
        .eq("id", addressId)
        .eq("customer_id", user.id)
        .select()
        .single();

      if (error) {
        console.error("Erro ao atualizar endereço:", error);
        return { success: false, error: "Erro ao atualizar endereço" };
      }

      // Log de auditoria
      await customerAuthService.logAction("update_address", `Endereço atualizado: ${addressId}`);

      return { success: true, data: data as CustomerAddress };
    } catch (error) {
      console.error("Erro ao atualizar endereço:", error);
      return { success: false, error: "Erro ao atualizar endereço" };
    }
  },

  /**
   * Deletar endereço
   */
  deleteAddress: async (addressId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return { success: false, error: "Usuário não autenticado" };
      }

      // Verificar se endereço pertence ao usuário
      const existing = await customerAddressService.getAddressById(addressId);
      if (!existing) {
        return { success: false, error: "Endereço não encontrado" };
      }

      // Deletar
      const { error } = await supabase
        .from("customer_addresses")
        .delete()
        .eq("id", addressId)
        .eq("customer_id", user.id);

      if (error) {
        console.error("Erro ao deletar endereço:", error);
        return { success: false, error: "Erro ao deletar endereço" };
      }

      // Se era o padrão, marcar o primeiro como padrão
      if (existing.is_default) {
        const addresses = await customerAddressService.getAddresses();
        if (addresses.length > 0) {
          await supabase
            .from("customer_addresses")
            .update({ is_default: true })
            .eq("id", addresses[0].id);
        }
      }

      // Log de auditoria
      await customerAuthService.logAction("delete_address", `Endereço deletado: ${addressId}`);

      return { success: true };
    } catch (error) {
      console.error("Erro ao deletar endereço:", error);
      return { success: false, error: "Erro ao deletar endereço" };
    }
  },

  /**
   * Definir endereço como padrão
   */
  setDefaultAddress: async (addressId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const user = await customerAuthService.getUser();
      
      if (!user) {
        return { success: false, error: "Usuário não autenticado" };
      }

      // Verificar se endereço pertence ao usuário
      const existing = await customerAddressService.getAddressById(addressId);
      if (!existing) {
        return { success: false, error: "Endereço não encontrado" };
      }

      // Remover is_default dos outros
      await supabase
        .from("customer_addresses")
        .update({ is_default: false })
        .eq("customer_id", user.id);

      // Marcar como padrão
      const { error } = await supabase
        .from("customer_addresses")
        .update({ is_default: true })
        .eq("id", addressId);

      if (error) {
        console.error("Erro ao atualizar endereço padrão:", error);
        return { success: false, error: "Erro ao atualizar endereço padrão" };
      }

      return { success: true };
    } catch (error) {
      console.error("Erro ao definir endereço padrão:", error);
      return { success: false, error: "Erro ao definir endereço padrão" };
    }
  },
};
