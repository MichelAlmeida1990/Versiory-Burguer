"use client";

// Sistema de perfil de cliente - isolado por cliente
// Cada cliente tem seus próprios dados de endereço e preferências

export interface CustomerAddress {
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  latitude: number;
  longitude: number;
}

export interface CustomerProfile {
  id: string;
  email: string;
  name: string;
  phone?: string;
  address?: CustomerAddress;
  createdAt: string;
  updatedAt: string;
}

interface CustomerProfileService {
  profile: CustomerProfile | null;
  loadProfile: () => void;
  saveProfile: (profile: Partial<CustomerProfile>) => Promise<boolean>;
  updateAddress: (address: CustomerAddress) => Promise<boolean>;
  clearProfile: () => void;
  hasAddress: () => boolean;
}

// "Banco de dados" local de perfis (localStorage)
const PROFILES_DB: Record<string, CustomerProfile> = {};

export const customerProfile: CustomerProfileService = {
  profile: null,

  loadProfile: () => {
    if (typeof window === 'undefined') return;
    
    const user = JSON.parse(localStorage.getItem('customer_user') || '{}');
    if (!user.id) return;

    // Carregar perfil do localStorage
    const savedProfile = localStorage.getItem(`customer_profile_${user.id}`);
    if (savedProfile) {
      try {
        customerProfile.profile = JSON.parse(savedProfile);
      } catch (error) {
        console.error('Erro ao carregar perfil:', error);
        customerProfile.profile = null;
      }
    } else {
      // Criar perfil básico se não existir
      customerProfile.profile = {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      customerProfile.saveProfile(customerProfile.profile);
    }
  },

  saveProfile: async (profileData: Partial<CustomerProfile>): Promise<boolean> => {
    try {
      if (!customerProfile.profile) return false;

      const updatedProfile: CustomerProfile = {
        ...customerProfile.profile,
        ...profileData,
        updatedAt: new Date().toISOString()
      };

      customerProfile.profile = updatedProfile;

      // Salvar no localStorage isolado por cliente
      localStorage.setItem(`customer_profile_${updatedProfile.id}`, JSON.stringify(updatedProfile));
      
      return true;
    } catch (error) {
      console.error('Erro ao salvar perfil:', error);
      return false;
    }
  },

  updateAddress: async (address: CustomerAddress): Promise<boolean> => {
    return customerProfile.saveProfile({ address });
  },

  clearProfile: () => {
    if (customerProfile.profile) {
      localStorage.removeItem(`customer_profile_${customerProfile.profile.id}`);
    }
    customerProfile.profile = null;
  },

  hasAddress: (): boolean => {
    return !!customerProfile.profile?.address;
  }
};

// Carregar perfil na inicialização
if (typeof window !== 'undefined') {
  customerProfile.loadProfile();
}
