-- CONVERSAO_V1.sql — Lote de conversão (Versiory Eats)
-- Rodar no SQL Editor do Supabase. Idempotente.
-- O código degrada com segurança antes desta migration (sem cupom,
-- sem frete grátis, sem destaques/selos), mas as funcionalidades só
-- ligam depois de aplicar.

-- 1) Destaques ("mais pedidos" configurável) e selos nos produtos
ALTER TABLE products ADD COLUMN IF NOT EXISTS featured BOOLEAN DEFAULT false;
ALTER TABLE products ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';

-- 2) Configuração de promoção da loja (frete grátis a partir de R$ X)
CREATE TABLE IF NOT EXISTS store_promotion_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  free_shipping_min DECIMAL(10,2), -- NULL = desligado
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
INSERT INTO store_promotion_settings (id, free_shipping_min)
VALUES (1, NULL) ON CONFLICT (id) DO NOTHING;
ALTER TABLE store_promotion_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Promotion settings are viewable by everyone" ON store_promotion_settings;
CREATE POLICY "Promotion settings are viewable by everyone"
  ON store_promotion_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage promotion settings" ON store_promotion_settings;
CREATE POLICY "Admins manage promotion settings"
  ON store_promotion_settings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));

-- 3) Cupons com regra — SEM leitura pública (códigos não são listáveis
--    pelo cliente; validação só via API service-role)
CREATE TABLE IF NOT EXISTS coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent','fixed')),
  discount_value DECIMAL(10,2) NOT NULL CHECK (discount_value > 0),
  min_subtotal DECIMAL(10,2) DEFAULT 0,
  max_uses_per_phone INTEGER,
  starts_at TIMESTAMP WITH TIME ZONE,
  expires_at TIMESTAMP WITH TIME ZONE,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage coupons" ON coupons;
CREATE POLICY "Admins manage coupons" ON coupons FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));

-- 4) Resgates (limite por telefone) — sem acesso do cliente
CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id UUID NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  order_id UUID,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS coupon_redemptions_coupon_phone_idx
  ON coupon_redemptions (coupon_id, phone);
ALTER TABLE coupon_redemptions ENABLE ROW LEVEL SECURITY;
-- Nenhuma política para anon/authenticated: só service-role.

-- 5) Registro do cupom/desconto no pedido
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount DECIMAL(10,2) DEFAULT 0;
