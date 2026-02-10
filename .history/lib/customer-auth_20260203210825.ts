"use client";

// Sistema de autenticação isolado para clientes (localStorage)
// Separado do Supabase Auth que é usado apenas para admin

interface CustomerUser {
  id: string;
  email: string;
  name: string;
  phone?: string;
}

interface CustomerAuth {
  user: CustomerUser | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (email: string, password: string, name: string) => Promise<boolean>;
  logout: () => void;
  isAuthenticated: () => boolean;
}

// Simulação de banco de dados de clientes (em produção, usar Supabase tables separadas)
const CUSTOMERS_DB: any[] = [
  {
    id: "1",
    email: "cliente@demo.com",
    name: "Cliente Demo",
    password: "demo123"
  }
];

export const customerAuth: CustomerAuth = {
  user: null,

  login: async (email: string, password: string): Promise<boolean> => {
    try {
      // Simulação de login - em produção, buscar no Supabase
      const customer = CUSTOMERS_DB.find(c => c.email === email && (c as any).password === password);
      
      if (customer) {
        const { password, ...customerWithoutPassword } = customer as any;
        customerAuth.user = customerWithoutPassword;
        
        // Salvar no localStorage
        localStorage.setItem('customer_user', JSON.stringify(customerWithoutPassword));
        
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('Erro no login do cliente:', error);
      return false;
    }
  },

  register: async (email: string, password: string, name: string): Promise<boolean> => {
    try {
      // Simulação de registro - em produção, salvar no Supabase
      const newCustomer: CustomerUser = {
        id: Date.now().toString(),
        email,
        name,
      };
      
      // Adicionar ao "banco" (simulação)
      (CUSTOMERS_DB as any).push({ ...newCustomer, password });
      
      // ⚠️ IMPORTANTE: NÃO faz login automático
      // Cliente precisa fazer login manualmente na página de login
      customerAuth.user = null;
      localStorage.removeItem('customer_user');
      
      return true;
    } catch (error) {
      console.error('Erro no registro do cliente:', error);
      return false;
    }
  },

  logout: () => {
    // Limpar carrinho do cliente ao fazer logout
    if (typeof window !== 'undefined') {
      const userId = customerAuth.user?.id || 'guest';
      const cartKey = `cart-storage-${userId}`;
      localStorage.removeItem(cartKey);
    }
    
    customerAuth.user = null;
    localStorage.removeItem('customer_user');
  },

  isAuthenticated: (): boolean => {
    return !!customerAuth.user;
  }
};

// Carregar usuário do localStorage na inicialização
if (typeof window !== 'undefined') {
  const savedUser = localStorage.getItem('customer_user');
  if (savedUser) {
    try {
      customerAuth.user = JSON.parse(savedUser);
    } catch (error) {
      console.error('Erro ao carregar usuário do localStorage:', error);
      localStorage.removeItem('customer_user');
    }
  }
}
