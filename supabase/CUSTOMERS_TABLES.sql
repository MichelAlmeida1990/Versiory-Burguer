-- ============================================
-- CLIENTES - Tabelas e Segurança (RLS)
-- ============================================
-- Este script cria a estrutura de dados para clientes
-- Usando Supabase Auth integrado com RLS

-- 1. TABELA: customers (Perfil do Cliente)
-- ============================================
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  phone VARCHAR(20),
  avatar_url TEXT,
  document_id VARCHAR(20), -- CPF/CNPJ
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  last_login TIMESTAMP WITH TIME ZONE,
  is_active BOOLEAN DEFAULT true
);

-- Índices para melhor performance
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at DESC);

-- Telefone opcional no perfil: signup não coleta phone.
ALTER TABLE customers ALTER COLUMN phone DROP NOT NULL;
-- Garantir compatibilidade: adicionar coluna is_active caso a tabela exista sem ela
ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
-- Garantir compatibilidade: adicionar coluna document_id caso a tabela exista sem ela
ALTER TABLE customers ADD COLUMN IF NOT EXISTS document_id VARCHAR(20);

-- 2. TABELA: customer_addresses (Endereços de Entrega)
-- ============================================
CREATE TABLE IF NOT EXISTS customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  street VARCHAR(255) NOT NULL,
  number VARCHAR(10) NOT NULL,
  complement VARCHAR(255),
  neighborhood VARCHAR(255) NOT NULL,
  city VARCHAR(255) NOT NULL,
  state VARCHAR(2) NOT NULL,
  zipCode VARCHAR(10) NOT NULL,
  latitude FLOAT8,
  longitude FLOAT8,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer_id ON customer_addresses(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_addresses_default ON customer_addresses(customer_id, is_default);

-- 3. TABELA: customer_sessions (Sessões Ativas)
-- ============================================
CREATE TABLE IF NOT EXISTS customer_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  refresh_token VARCHAR(500) NOT NULL UNIQUE,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  user_agent TEXT,
  ip_address VARCHAR(45),
  device_name VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_customer_sessions_customer_id ON customer_sessions(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_sessions_expires_at ON customer_sessions(expires_at);

-- 4. TABELA: customer_favorites (Produtos Favoritos)
-- ============================================
CREATE TABLE IF NOT EXISTS customer_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(customer_id, product_id)
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_customer_favorites_customer_id ON customer_favorites(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_favorites_created_at ON customer_favorites(created_at DESC);

-- 5. TABELA: customer_preferences (Preferências do Cliente)
-- ============================================
CREATE TABLE IF NOT EXISTS customer_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  preferred_payment_method VARCHAR(50), -- 'pix', 'credit_card', 'cash'
  preferred_address_id UUID REFERENCES customer_addresses(id) ON DELETE SET NULL,
  receive_notifications BOOLEAN DEFAULT true,
  receive_emails BOOLEAN DEFAULT true,
  receive_sms BOOLEAN DEFAULT false,
  receive_whatsapp BOOLEAN DEFAULT false,
  language VARCHAR(10) DEFAULT 'pt-BR',
  theme VARCHAR(20) DEFAULT 'light',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. TABELA: customer_audit (Auditoria)
-- ============================================
CREATE TABLE IF NOT EXISTS customer_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  action VARCHAR(50) NOT NULL, -- 'login', 'update_profile', 'add_address', etc
  description TEXT,
  ip_address VARCHAR(45),
  user_agent TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_customer_audit_customer_id ON customer_audit(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_audit_created_at ON customer_audit(created_at DESC);

-- ============================================
-- ROW LEVEL SECURITY (RLS) - POLÍTICAS
-- ============================================

-- Habilitar RLS em todas as tabelas
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_audit ENABLE ROW LEVEL SECURITY;

-- ============ CUSTOMERS ============

-- 1. Clientes podem ler seus próprios dados
CREATE POLICY "customers_read_own"
  ON customers FOR SELECT
  USING (auth.uid() = id);

-- 2. Clientes podem atualizar seus próprios dados
CREATE POLICY "customers_update_own"
  ON customers FOR UPDATE
  USING (auth.uid() = id);

-- 3. System pode inserir novos clientes (durante signup)
CREATE POLICY "customers_insert_own"
  ON customers FOR INSERT
  WITH CHECK (auth.uid() = id);

-- ============ CUSTOMER_ADDRESSES ============

-- 1. Clientes podem ler seus próprios endereços
CREATE POLICY "addresses_read_own"
  ON customer_addresses FOR SELECT
  USING (customer_id = auth.uid());

-- 2. Clientes podem criar seus endereços
CREATE POLICY "addresses_insert_own"
  ON customer_addresses FOR INSERT
  WITH CHECK (customer_id = auth.uid());

-- 3. Clientes podem atualizar seus endereços
CREATE POLICY "addresses_update_own"
  ON customer_addresses FOR UPDATE
  USING (customer_id = auth.uid());

-- 4. Clientes podem deletar seus endereços
CREATE POLICY "addresses_delete_own"
  ON customer_addresses FOR DELETE
  USING (customer_id = auth.uid());

-- ============ CUSTOMER_SESSIONS ============

-- 1. Clientes podem ler suas próprias sessões
CREATE POLICY "sessions_read_own"
  ON customer_sessions FOR SELECT
  USING (customer_id = auth.uid());

-- 2. System pode criar sessões
CREATE POLICY "sessions_insert_own"
  ON customer_sessions FOR INSERT
  WITH CHECK (customer_id = auth.uid());

-- 3. Clientes podem deletar suas sessões (logout)
CREATE POLICY "sessions_delete_own"
  ON customer_sessions FOR DELETE
  USING (customer_id = auth.uid());

-- ============ CUSTOMER_FAVORITES ============

-- 1. Clientes podem ler seus favoritos
CREATE POLICY "favorites_read_own"
  ON customer_favorites FOR SELECT
  USING (customer_id = auth.uid());

-- 2. Clientes podem criar favoritos
CREATE POLICY "favorites_insert_own"
  ON customer_favorites FOR INSERT
  WITH CHECK (customer_id = auth.uid());

-- 3. Clientes podem deletar seus favoritos
CREATE POLICY "favorites_delete_own"
  ON customer_favorites FOR DELETE
  USING (customer_id = auth.uid());

-- ============ CUSTOMER_PREFERENCES ============

-- 1. Clientes podem ler suas preferências
CREATE POLICY "preferences_read_own"
  ON customer_preferences FOR SELECT
  USING (customer_id = auth.uid());

-- 2. Clientes podem atualizar suas preferências
CREATE POLICY "preferences_update_own"
  ON customer_preferences FOR UPDATE
  USING (customer_id = auth.uid());

-- 3. System pode inserir preferências (durante signup)
CREATE POLICY "preferences_insert_own"
  ON customer_preferences FOR INSERT
  WITH CHECK (customer_id = auth.uid());

-- ============ CUSTOMER_AUDIT ============

-- 1. Clientes podem ler seus próprios logs
CREATE POLICY "audit_read_own"
  ON customer_audit FOR SELECT
  USING (customer_id = auth.uid());

-- 2. System pode inserir logs (automático)
CREATE POLICY "audit_insert_own"
  ON customer_audit FOR INSERT
  WITH CHECK (customer_id = auth.uid());

-- ============================================
-- FUNÇÕES AUXILIARES
-- ============================================

-- Função para criar perfil do cliente automaticamente após signup
CREATE OR REPLACE FUNCTION public.handle_new_customer()
RETURNS TRIGGER AS $$
BEGIN
  -- phone é opcional no signup (coletado no checkout); nunca derrubar o
  -- cadastro por ausência de telefone.
  INSERT INTO public.customers (id, email, name, phone)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    NULLIF(NEW.raw_user_meta_data->>'phone', '')
  )
  ON CONFLICT (id) DO NOTHING;

  -- Criar preferências padrão
  INSERT INTO public.customer_preferences (customer_id)
  VALUES (NEW.id)
  ON CONFLICT (customer_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Trigger para executar a função ao criar novo usuário
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_customer();

-- Função para atualizar último login
CREATE OR REPLACE FUNCTION public.update_last_login()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.customers
  SET last_login = NOW()
  WHERE id = NEW.customer_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Trigger para atualizar last_login ao criar sessão
DROP TRIGGER IF EXISTS on_customer_session_created ON customer_sessions;
CREATE TRIGGER on_customer_session_created
  AFTER INSERT ON customer_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_last_login();

-- Função para registrar auditoria
CREATE OR REPLACE FUNCTION public.audit_customer_action(
  p_customer_id UUID,
  p_action VARCHAR,
  p_description TEXT DEFAULT NULL,
  p_ip_address VARCHAR DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS void AS $$
BEGIN
  INSERT INTO public.customer_audit (customer_id, action, description, ip_address, user_agent)
  VALUES (p_customer_id, p_action, p_description, p_ip_address, p_user_agent);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ============================================
-- VIEWS ÚTEIS
-- ============================================

-- View: Clientes com endereço padrão
CREATE OR REPLACE VIEW customer_with_default_address AS
SELECT
  c.id,
  c.email,
  c.name,
  c.phone,
  ca.id as address_id,
  ca.street,
  ca.number,
  ca.complement,
  ca.neighborhood,
  ca.city,
  ca.state,
  ca.zipCode,
  ca.latitude,
  ca.longitude
FROM customers c
LEFT JOIN customer_addresses ca ON c.id = ca.customer_id AND ca.is_default = true
WHERE COALESCE(c.is_active, true) = true; -- Filter active customers (defaults to true if null)

-- ============================================
-- DADOS INICIAIS (OPCIONAL)
-- ============================================

-- Você pode adicionar dados de teste aqui
-- INSERT INTO customers (id, email, name) VALUES (...)

-- ============================================
-- COMENTÁRIOS E DOCUMENTAÇÃO
-- ============================================

COMMENT ON TABLE customers IS 'Perfil dos clientes - dados pessoais e informações de conta';
COMMENT ON TABLE customer_addresses IS 'Endereços de entrega dos clientes - permite múltiplos endereços';
COMMENT ON TABLE customer_sessions IS 'Sessões ativas dos clientes - para logout e controle multi-dispositivo';
COMMENT ON TABLE customer_favorites IS 'Produtos favoritos dos clientes - para recomendações futuras';
COMMENT ON TABLE customer_preferences IS 'Preferências personalizadas de cada cliente - pagamento, notificações, etc';
COMMENT ON TABLE customer_audit IS 'Log de auditoria - rastreia ações dos clientes para compliance';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'customers' AND column_name = 'document_id'
  ) THEN
    COMMENT ON COLUMN customers.document_id IS 'CPF ou CNPJ do cliente - para future integration com sistema de pagamento';
  END IF;
END;
$$;
COMMENT ON COLUMN customer_addresses.latitude IS 'Latitude para mapa e cálculo de distância de entrega';
COMMENT ON COLUMN customer_addresses.longitude IS 'Longitude para mapa e cálculo de distância de entrega';
COMMENT ON COLUMN customer_preferences.preferred_payment_method IS 'pix, credit_card, cash, etc';

-- ============================================
-- FIM DO SCRIPT
-- ============================================
-- Data: 03/02/2026
-- Status: Pronto para produção
-- Compatível com: Supabase
-- ============================================
