-- ============================================================================
-- RETENCAO_V1.sql — Lote de retenção (Versiory Eats)
-- Como aplicar: SQL Editor do Supabase. Idempotente.
--
-- 1. Configurações da loja em store_promotion_settings (linha id=1):
--    whatsapp_number (botão "falar com a loja"; vazio = botão oculto),
--    eta_min_minutes/eta_max_minutes (faixa honesta de tempo; vazio =
--    não exibe), cupom de recompra (ligar/desligar, % ou R$, validade).
-- 2. coupons.bound_phone: cupom de recompra é único POR TELEFONE —
--    outro telefone não consegue usar o código (regra no servidor).
-- 3. orders.repurchase_coupon_code: cupom gerado na entrega, exibido
--    na página do pedido (idempotência: um cupom por pedido).
-- 4. order_reviews: avaliação pós-pedido, 1 por pedido (unique),
--    escrita só via API service-role com token do pedido; leitura
--    pública NÃO (nota média sai por API agregada), admin lê.
-- ============================================================================

ALTER TABLE store_promotion_settings
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT;
ALTER TABLE store_promotion_settings
  ADD COLUMN IF NOT EXISTS eta_min_minutes INTEGER;
ALTER TABLE store_promotion_settings
  ADD COLUMN IF NOT EXISTS eta_max_minutes INTEGER;
ALTER TABLE store_promotion_settings
  ADD COLUMN IF NOT EXISTS repurchase_enabled BOOLEAN DEFAULT false;
ALTER TABLE store_promotion_settings
  ADD COLUMN IF NOT EXISTS repurchase_type TEXT DEFAULT 'percent'
    CHECK (repurchase_type IN ('percent', 'fixed'));
ALTER TABLE store_promotion_settings
  ADD COLUMN IF NOT EXISTS repurchase_value DECIMAL(10,2);
ALTER TABLE store_promotion_settings
  ADD COLUMN IF NOT EXISTS repurchase_valid_days INTEGER DEFAULT 30;

ALTER TABLE coupons ADD COLUMN IF NOT EXISTS bound_phone TEXT;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS repurchase_coupon_code TEXT;

CREATE TABLE IF NOT EXISTS order_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags TEXT[] DEFAULT '{}',
  comment TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE order_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view reviews" ON order_reviews;
CREATE POLICY "Admins view reviews" ON order_reviews
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
        AND user_profiles.role = 'admin'
    )
  );
-- Sem política de INSERT/UPDATE/DELETE para anon/authenticated:
-- avaliação entra só pela API (service-role) validando o token.
