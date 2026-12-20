-- ============================================================================
-- SCHEMA_ALIGN_V2.sql — Versiory Eats
-- Alinha o banco real (Supabase hibtybvsryravqmqozne) ao contrato que o
-- código em produção (main 9eb0fdf) espera.
--
-- Por que existe: PIX_CANAL_MESAS_V1.sql nunca foi efetivamente aplicada
-- neste banco — ela começa com ALTER TABLE orders ALTER COLUMN user_id,
-- coluna que não existe no schema real, então a transação inteira falha.
-- O mesmo vale para CONVERSAO_V1/RETENCAO_V1 (coupons/products reais têm
-- outros nomes). Resultado provado em 2026-12-19: checkout em Dinheiro
-- falhava e nenhum pedido era criado.
--
-- Regras desta migration:
--   * ADITIVA: nenhum DROP TABLE / DROP COLUMN; dados existentes ficam.
--   * Idempotente: pode rodar de novo sem erro.
--   * Colunas reais e colunas do código coexistem e são espelhadas nas
--     RPCs (address<->delivery_address, discount_amount<->discount,
--     channel<->source_channel, pix_status<->payment_status etc.), para
--     admin/relatórios antigos e o código novo lerem o mesmo pedido.
--   * NÃO liga Pix: MP_PIX_ENABLED continua sendo a chave, na Vercel.
-- Aplicar no SQL Editor do Supabase ANTES do deploy desta branch
-- (o código novo também funciona depois dela; a ordem segura é
-- migration -> deploy -> teste Dinheiro -> só então avaliar Pix).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 0) Tabelas que o código exige e podem não existir (cria só se faltar).
--    Se já existirem com outro desenho, nada é alterado aqui; as colunas
--    faltantes são adicionadas nas seções seguintes.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  image TEXT,
  "order" INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS product_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT DEFAULT 'single',
  required BOOLEAN DEFAULT false,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS product_option_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  option_id UUID REFERENCES product_options(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_modifier DECIMAL(10,2) DEFAULT 0,
  display_order INTEGER DEFAULT 0,
  available BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY,
  role TEXT DEFAULT 'customer',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY,
  email TEXT,
  name TEXT,
  phone TEXT,
  document_id TEXT,
  avatar_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS customer_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID,
  action TEXT,
  description TEXT,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID,
  street TEXT, number TEXT, complement TEXT, neighborhood TEXT,
  city TEXT, state TEXT, "zipCode" TEXT,
  latitude DECIMAL, longitude DECIMAL,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  street TEXT, number TEXT, complement TEXT, neighborhood TEXT,
  city TEXT, state TEXT, zip_code TEXT, type TEXT,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 1) orders: colunas do código (aditivas) + backfill a partir das reais.
-- ----------------------------------------------------------------------------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_email TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount DECIMAL(10,2) DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_channel TEXT NOT NULL DEFAULT 'own';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS external_order_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'not_required';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS closed_by UUID;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS inventory_restored_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_idempotency_key TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_payment_reconcile_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS access_token UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE orders ADD COLUMN IF NOT EXISTS repurchase_coupon_code TEXT;

UPDATE orders SET delivery_address = address
 WHERE delivery_address IS NULL AND address IS NOT NULL;
UPDATE orders SET discount = COALESCE(discount_amount, 0)
 WHERE COALESCE(discount, 0) = 0 AND COALESCE(discount_amount, 0) <> 0;
UPDATE orders SET source_channel = CASE
    WHEN channel IN ('table','admin','ifood','99food','keeta') THEN channel
    WHEN delivery_type = 'table' THEN 'table'
    ELSE 'own' END
 WHERE source_channel = 'own';
UPDATE orders SET payment_status = CASE
    WHEN pix_status IN ('paid','pending','expired','cancelled','refunded')
      THEN pix_status
    WHEN payment_method = 'pix' AND status <> 'cancelled' THEN 'pending'
    ELSE 'not_required' END
 WHERE payment_status = 'not_required';
UPDATE orders SET payment_expires_at = pix_expires_at
 WHERE payment_expires_at IS NULL AND pix_expires_at IS NOT NULL;
UPDATE orders SET paid_at = pix_paid_at
 WHERE paid_at IS NULL AND pix_paid_at IS NOT NULL;

DO $$ BEGIN
  ALTER TABLE orders ADD CONSTRAINT orders_source_channel_check
    CHECK (source_channel IN ('own','table','admin','ifood','99food','keeta'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE orders ADD CONSTRAINT orders_payment_status_check
    CHECK (payment_status IN ('not_required','pending','paid','expired','cancelled','refunded'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS orders_checkout_idempotency_uidx
  ON orders(checkout_idempotency_key)
  WHERE checkout_idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS orders_external_channel_uidx
  ON orders(source_channel, external_order_id)
  WHERE external_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_pix_expiry_idx
  ON orders(payment_status, payment_expires_at)
  WHERE payment_status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS orders_repurchase_coupon_code_uidx
  ON orders(repurchase_coupon_code) WHERE repurchase_coupon_code IS NOT NULL;
DO $$ BEGIN
  CREATE UNIQUE INDEX orders_access_token_uidx ON orders(access_token);
EXCEPTION WHEN duplicate_table THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 2) order_items / order_item_options: nomes do código + espelho dos reais.
-- ----------------------------------------------------------------------------
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS observations TEXT;
UPDATE order_items SET observations = notes
 WHERE observations IS NULL AND notes IS NOT NULL;

ALTER TABLE order_item_options ADD COLUMN IF NOT EXISTS option_id UUID;
ALTER TABLE order_item_options ADD COLUMN IF NOT EXISTS option_value_id UUID;
ALTER TABLE order_item_options ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE order_item_options ADD COLUMN IF NOT EXISTS value_name TEXT;
ALTER TABLE order_item_options ADD COLUMN IF NOT EXISTS price_modifier DECIMAL(10,2) DEFAULT 0;
UPDATE order_item_options
   SET name = COALESCE(name, option_name),
       value_name = COALESCE(value_name, option_value),
       price_modifier = CASE WHEN COALESCE(price_modifier,0) = 0
                             THEN COALESCE(price,0) ELSE price_modifier END;

-- ----------------------------------------------------------------------------
-- 3) products: destaques/selos/restaurante que o admin lê.
-- ----------------------------------------------------------------------------
ALTER TABLE products ADD COLUMN IF NOT EXISTS featured BOOLEAN DEFAULT false;
ALTER TABLE products ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}';
ALTER TABLE products ADD COLUMN IF NOT EXISTS restaurant_id UUID;
UPDATE products SET featured = COALESCE(is_featured, false)
 WHERE COALESCE(featured, false) = false AND COALESCE(is_featured, false) = true;

-- ----------------------------------------------------------------------------
-- 4) coupons / coupon_redemptions: nomes do código + backfill dos reais.
-- ----------------------------------------------------------------------------
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS min_subtotal DECIMAL(10,2) DEFAULT 0;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS max_uses_per_phone INTEGER;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS bound_phone TEXT;
UPDATE coupons SET
  min_subtotal = COALESCE(NULLIF(min_subtotal,0), min_order_value, 0),
  max_uses_per_phone = COALESCE(max_uses_per_phone, max_uses_per_customer),
  starts_at = COALESCE(starts_at, valid_from),
  expires_at = COALESCE(expires_at, valid_until),
  active = COALESCE(is_active, active, true);
DO $$ BEGIN
  CREATE UNIQUE INDEX coupons_code_uidx ON coupons(code);
EXCEPTION WHEN duplicate_table THEN NULL;
          WHEN unique_violation THEN NULL; END $$;
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage coupons" ON coupons;
CREATE POLICY "Admins manage coupons" ON coupons FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
-- Sem leitura pública: código de cupom não é listável pelo cliente.

ALTER TABLE coupon_redemptions ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE coupon_redemptions ADD COLUMN IF NOT EXISTS restored_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS coupon_redemptions_order_uidx
  ON coupon_redemptions(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS coupon_redemptions_coupon_phone_idx
  ON coupon_redemptions(coupon_id, phone);
ALTER TABLE coupon_redemptions ENABLE ROW LEVEL SECURITY;
-- Sem políticas: só service-role.

-- ----------------------------------------------------------------------------
-- 5) tables / store_payment_settings: colunas do código + espelho.
-- ----------------------------------------------------------------------------
ALTER TABLE tables ADD COLUMN IF NOT EXISTS label TEXT;
ALTER TABLE tables ADD COLUMN IF NOT EXISTS qr_token TEXT;
ALTER TABLE tables ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true;
ALTER TABLE tables ADD COLUMN IF NOT EXISTS current_order_id UUID REFERENCES orders(id);
UPDATE tables SET label = COALESCE(label, name),
                  active = COALESCE(is_active, active, true);
ALTER TABLE tables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir leitura pública de mesas" ON tables;
DROP POLICY IF EXISTS "Permitir admin gerenciar mesas" ON tables;
DROP POLICY IF EXISTS "Acesso Total Mesas" ON tables;
DROP POLICY IF EXISTS "Admins manage tables" ON tables;
CREATE POLICY "Admins manage tables" ON tables
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));

ALTER TABLE store_payment_settings ADD COLUMN IF NOT EXISTS pix_enabled BOOLEAN DEFAULT false;
ALTER TABLE store_payment_settings ADD COLUMN IF NOT EXISTS pix_provider TEXT DEFAULT 'mercado_pago';
ALTER TABLE store_payment_settings ADD COLUMN IF NOT EXISTS tables_enabled BOOLEAN DEFAULT true;

-- ----------------------------------------------------------------------------
-- 6) Tabelas novas do desenho do código (preço por canal, pagamentos,
--    idempotência admin, promoções/retenção, avaliações, histórico).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_channel_prices (
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('own','table','admin','ifood','99food','keeta')),
  price DECIMAL(10,2) NOT NULL CHECK (price >= 0),
  available BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (product_id, channel)
);
ALTER TABLE product_channel_prices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage channel prices" ON product_channel_prices;
CREATE POLICY "Admins manage channel prices" ON product_channel_prices
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
-- Sem leitura pública: preço de marketplace não vaza para o cliente.

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'mercado_pago',
  method TEXT NOT NULL DEFAULT 'pix' CHECK (method = 'pix'),
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid','expired','cancelled','refunded','failed')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  external_id TEXT,
  external_reference TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  qr_code TEXT,
  qr_code_base64 TEXT,
  expires_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  provider_status TEXT,
  audit JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, attempt),
  UNIQUE (external_reference),
  UNIQUE (idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS payments_external_id_uidx
  ON payments(provider, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_order_idx ON payments(order_id, created_at DESC);
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view payments" ON payments;
CREATE POLICY "Admins view payments" ON payments
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
-- Escrita só service-role (API), nunca pelo navegador.

CREATE TABLE IF NOT EXISTS admin_operations (
  idempotency_key TEXT PRIMARY KEY,
  operation TEXT NOT NULL,
  actor_id UUID,
  result JSONB NOT NULL,
  payload_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE admin_operations ADD COLUMN IF NOT EXISTS payload_hash TEXT;
ALTER TABLE admin_operations ENABLE ROW LEVEL SECURITY;
-- Sem políticas: só service-role.

CREATE TABLE IF NOT EXISTS store_promotion_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  free_shipping_min DECIMAL(10,2),
  whatsapp_number TEXT,
  eta_min_minutes INTEGER,
  eta_max_minutes INTEGER,
  repurchase_enabled BOOLEAN DEFAULT false,
  repurchase_type TEXT DEFAULT 'percent' CHECK (repurchase_type IN ('percent','fixed')),
  repurchase_value DECIMAL(10,2),
  repurchase_valid_days INTEGER DEFAULT 30,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS free_shipping_min DECIMAL(10,2);
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS whatsapp_number TEXT;
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS eta_min_minutes INTEGER;
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS eta_max_minutes INTEGER;
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS repurchase_enabled BOOLEAN DEFAULT false;
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS repurchase_type TEXT DEFAULT 'percent';
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS repurchase_value DECIMAL(10,2);
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS repurchase_valid_days INTEGER DEFAULT 30;
ALTER TABLE store_promotion_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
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

CREATE TABLE IF NOT EXISTS order_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags TEXT[] DEFAULT '{}',
  comment TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE order_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view reviews" ON order_reviews;
CREATE POLICY "Admins view reviews" ON order_reviews
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
-- Avaliação entra só pela API (service-role) validando o token do pedido.

CREATE TABLE IF NOT EXISTS order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view order status history" ON order_status_history;
CREATE POLICY "Admins view order status history" ON order_status_history
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));

-- ----------------------------------------------------------------------------
-- 7) RPCs do código, adaptadas: gravam colunas novas E reais (espelho).
--    As RPCs antigas de outra assinatura (ex.: create_order_transaction
--    de 13 args, open_table_transaction de 3) NÃO são removidas; o
--    PostgREST escolhe pela assinatura/nomes de argumento.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_order_transaction(
  p_order JSONB,
  p_items JSONB,
  p_coupon JSONB DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_item JSONB;
  v_option JSONB;
  v_order_item_id UUID;
  v_product products%ROWTYPE;
  v_existing orders%ROWTYPE;
  v_coupon coupons%ROWTYPE;
  v_coupon_uses INTEGER;
  v_subtotal NUMERIC;
BEGIN
  IF NULLIF(p_order->>'checkout_idempotency_key','') IS NOT NULL THEN
    SELECT * INTO v_existing FROM orders
     WHERE checkout_idempotency_key = p_order->>'checkout_idempotency_key'
     FOR UPDATE;
    IF FOUND THEN
      RETURN jsonb_build_object('order', to_jsonb(v_existing), 'duplicate', true);
    END IF;
  END IF;

  IF p_coupon IS NOT NULL AND NULLIF(p_coupon->>'coupon_id','') IS NOT NULL THEN
    SELECT * INTO v_coupon FROM coupons
     WHERE id = (p_coupon->>'coupon_id')::uuid FOR UPDATE;
    IF NOT FOUND
       OR COALESCE(v_coupon.active, v_coupon.is_active, true) = false
       OR (COALESCE(v_coupon.starts_at, v_coupon.valid_from) IS NOT NULL
           AND COALESCE(v_coupon.starts_at, v_coupon.valid_from) > NOW())
       OR (COALESCE(v_coupon.expires_at, v_coupon.valid_until) IS NOT NULL
           AND COALESCE(v_coupon.expires_at, v_coupon.valid_until) < NOW()) THEN
      RAISE EXCEPTION 'coupon_unavailable' USING ERRCODE = 'P0001';
    END IF;
    IF COALESCE(v_coupon.max_uses_per_phone, v_coupon.max_uses_per_customer) IS NOT NULL THEN
      IF NULLIF(p_coupon->>'phone','') IS NULL THEN
        RAISE EXCEPTION 'coupon_unavailable' USING ERRCODE = 'P0001';
      END IF;
      SELECT COUNT(*) INTO v_coupon_uses FROM coupon_redemptions
       WHERE coupon_id = v_coupon.id
         AND phone = p_coupon->>'phone'
         AND restored_at IS NULL;
      IF v_coupon_uses >= COALESCE(v_coupon.max_uses_per_phone, v_coupon.max_uses_per_customer) THEN
        RAISE EXCEPTION 'coupon_limit_reached' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  FOR v_item IN
    SELECT jsonb_build_object(
      'product_id', product_id,
      'quantity', SUM(quantity)::integer
    ) AS item
    FROM jsonb_to_recordset(COALESCE(p_items,'[]'::jsonb))
      AS x(product_id UUID, quantity INTEGER)
    GROUP BY product_id ORDER BY product_id
  LOOP
    SELECT * INTO v_product FROM products
     WHERE id = (v_item->>'product_id')::uuid FOR UPDATE;
    IF NOT FOUND OR v_product.available = false THEN
      RAISE EXCEPTION 'product_unavailable' USING ERRCODE = 'P0001';
    END IF;
    IF COALESCE(v_product.track_stock,false)
       AND COALESCE(v_product.stock_quantity,0) < (v_item->>'quantity')::integer THEN
      RAISE EXCEPTION 'insufficient_stock' USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  SELECT COALESCE(SUM((i->>'quantity')::integer * (i->>'price')::numeric), 0)
    INTO v_subtotal
    FROM jsonb_array_elements(COALESCE(p_items,'[]'::jsonb)) AS i;

  INSERT INTO orders (
    user_id, customer_name, customer_phone, customer_email,
    delivery_address, address, payment_method, delivery_type,
    total, subtotal, delivery_fee, status, table_id, coupon_code,
    discount, discount_amount, source_channel, channel,
    payment_status, pix_status, payment_expires_at, pix_expires_at,
    checkout_idempotency_key
  ) VALUES (
    NULLIF(p_order->>'user_id',''),
    NULLIF(p_order->>'customer_name',''),
    NULLIF(p_order->>'customer_phone',''),
    NULLIF(p_order->>'customer_email',''),
    COALESCE(p_order->>'delivery_address',''),
    COALESCE(p_order->>'delivery_address',''),
    p_order->>'payment_method',
    p_order->>'delivery_type',
    (p_order->>'total')::numeric,
    v_subtotal,
    COALESCE((p_order->>'delivery_fee')::numeric,0),
    COALESCE(NULLIF(p_order->>'status',''),'pending'),
    NULLIF(p_order->>'table_id','')::uuid,
    NULLIF(p_order->>'coupon_code',''),
    COALESCE((p_order->>'discount')::numeric,0),
    COALESCE((p_order->>'discount')::numeric,0),
    COALESCE(NULLIF(p_order->>'source_channel',''),'own'),
    CASE WHEN COALESCE(NULLIF(p_order->>'source_channel',''),'own') = 'own'
         THEN 'online'
         ELSE COALESCE(NULLIF(p_order->>'source_channel',''),'own') END,
    COALESCE(NULLIF(p_order->>'payment_status',''),'not_required'),
    CASE WHEN COALESCE(NULLIF(p_order->>'payment_status',''),'not_required') = 'not_required'
         THEN NULL
         ELSE COALESCE(NULLIF(p_order->>'payment_status',''),'not_required') END,
    NULLIF(p_order->>'payment_expires_at','')::timestamptz,
    NULLIF(p_order->>'payment_expires_at','')::timestamptz,
    NULLIF(p_order->>'checkout_idempotency_key','')
  ) RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items,'[]'::jsonb))
  LOOP
    SELECT * INTO v_product FROM products
     WHERE id = (v_item->>'product_id')::uuid;
    INSERT INTO order_items(
      order_id, product_id, quantity, price, product_name,
      observations, notes, subtotal
    ) VALUES (
      v_order.id,
      (v_item->>'product_id')::uuid,
      (v_item->>'quantity')::integer,
      (v_item->>'price')::numeric,
      v_product.name,
      NULLIF(v_item->>'observations',''),
      NULLIF(v_item->>'observations',''),
      (v_item->>'quantity')::integer * (v_item->>'price')::numeric
    ) RETURNING id INTO v_order_item_id;

    FOR v_option IN SELECT * FROM jsonb_array_elements(COALESCE(v_item->'options','[]'::jsonb))
    LOOP
      INSERT INTO order_item_options(
        order_item_id, option_id, option_value_id, name, value_name,
        price_modifier, option_name, option_value, price
      ) VALUES (
        v_order_item_id,
        NULLIF(v_option->>'option_id','')::uuid,
        NULLIF(v_option->>'option_value_id','')::uuid,
        NULLIF(v_option->>'name',''),
        v_option->>'value_name',
        COALESCE((v_option->>'price_modifier')::numeric,0),
        COALESCE(NULLIF(v_option->>'name',''), 'Opção'),
        v_option->>'value_name',
        COALESCE((v_option->>'price_modifier')::numeric,0)
      );
    END LOOP;

    UPDATE products
       SET stock_quantity = stock_quantity - (v_item->>'quantity')::integer,
           updated_at = NOW()
     WHERE id = (v_item->>'product_id')::uuid
       AND COALESCE(track_stock,false);
  END LOOP;

  IF p_coupon IS NOT NULL AND NULLIF(p_coupon->>'coupon_id','') IS NOT NULL THEN
    INSERT INTO coupon_redemptions(coupon_id, phone, order_id, discount_amount)
    VALUES ((p_coupon->>'coupon_id')::uuid, p_coupon->>'phone', v_order.id,
            COALESCE((p_coupon->>'discount_amount')::numeric, 0))
    ON CONFLICT (order_id) WHERE order_id IS NOT NULL DO NOTHING;
    UPDATE coupons SET usage_count = COALESCE(usage_count,0) + 1,
                       updated_at = NOW()
     WHERE id = (p_coupon->>'coupon_id')::uuid;
  END IF;

  RETURN jsonb_build_object('order', to_jsonb(v_order), 'duplicate', false);
EXCEPTION WHEN unique_violation THEN
  IF NULLIF(p_order->>'checkout_idempotency_key','') IS NOT NULL THEN
    SELECT * INTO v_existing FROM orders
     WHERE checkout_idempotency_key = p_order->>'checkout_idempotency_key';
    IF FOUND THEN
      RETURN jsonb_build_object('order', to_jsonb(v_existing), 'duplicate', true);
    END IF;
  END IF;
  RAISE;
END;
$$;

CREATE OR REPLACE FUNCTION expire_pix_order(
  p_order_id UUID,
  p_reason TEXT DEFAULT 'expired'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_item RECORD;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;
  IF v_order.payment_status = 'paid' OR v_order.status = 'delivered' THEN
    RETURN jsonb_build_object('found', true, 'changed', false, 'order', to_jsonb(v_order));
  END IF;
  IF v_order.inventory_restored_at IS NOT NULL THEN
    RETURN jsonb_build_object('found', true, 'changed', false, 'order', to_jsonb(v_order));
  END IF;

  FOR v_item IN
    SELECT product_id, SUM(quantity)::integer AS quantity
      FROM order_items WHERE order_id = p_order_id AND product_id IS NOT NULL
     GROUP BY product_id ORDER BY product_id
  LOOP
    UPDATE products
       SET stock_quantity = COALESCE(stock_quantity,0) + v_item.quantity,
           updated_at = NOW()
     WHERE id = v_item.product_id AND COALESCE(track_stock,false);
  END LOOP;

  UPDATE coupons c
     SET usage_count = GREATEST(COALESCE(c.usage_count,0) - 1, 0),
         updated_at = NOW()
    FROM coupon_redemptions r
   WHERE r.order_id = p_order_id AND r.restored_at IS NULL
     AND c.id = r.coupon_id;
  UPDATE coupon_redemptions
     SET restored_at = NOW()
   WHERE order_id = p_order_id AND restored_at IS NULL;

  UPDATE payments
     SET status = CASE WHEN p_reason = 'cancelled' THEN 'cancelled' ELSE 'expired' END,
         provider_status = COALESCE(provider_status, p_reason),
         updated_at = NOW()
   WHERE order_id = p_order_id AND status = 'pending';

  UPDATE orders
     SET status = 'cancelled',
         payment_status = CASE WHEN p_reason = 'cancelled' THEN 'cancelled' ELSE 'expired' END,
         pix_status = CASE WHEN p_reason = 'cancelled' THEN 'cancelled' ELSE 'expired' END,
         inventory_restored_at = NOW(),
         updated_at = NOW()
   WHERE id = p_order_id
   RETURNING * INTO v_order;

  UPDATE tables SET status='free', current_order_id=NULL
   WHERE current_order_id = p_order_id;

  RETURN jsonb_build_object('found', true, 'changed', true, 'order', to_jsonb(v_order));
END;
$$;

CREATE OR REPLACE FUNCTION mark_pix_order_paid(
  p_order_id UUID,
  p_payment_id UUID,
  p_external_id TEXT,
  p_provider_status TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('found', true, 'changed', false, 'order', to_jsonb(v_order));
  END IF;
  IF v_order.status = 'cancelled' OR v_order.payment_status IN ('expired','cancelled','refunded') THEN
    UPDATE payments SET audit = audit || jsonb_build_object(
      'late_payment_at', NOW(), 'provider_status', p_provider_status
    ), updated_at = NOW() WHERE id = p_payment_id;
    RETURN jsonb_build_object('found', true, 'changed', false, 'late', true, 'order', to_jsonb(v_order));
  END IF;

  UPDATE payments
     SET status = 'paid', external_id = COALESCE(external_id, p_external_id),
         provider_status = p_provider_status, paid_at = NOW(), updated_at = NOW()
   WHERE id = p_payment_id AND order_id = p_order_id;

  UPDATE orders
     SET payment_status = 'paid', pix_status = 'paid',
         pix_payment_id = COALESCE(pix_payment_id, p_external_id),
         paid_at = NOW(), pix_paid_at = NOW(), updated_at = NOW()
   WHERE id = p_order_id
   RETURNING * INTO v_order;
  RETURN jsonb_build_object('found', true, 'changed', true, 'order', to_jsonb(v_order));
END;
$$;

CREATE OR REPLACE FUNCTION open_table_transaction(
  p_table_id UUID,
  p_customer_name TEXT,
  p_actor_id UUID,
  p_idempotency_key TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table tables%ROWTYPE;
  v_order orders%ROWTYPE;
  v_result JSONB;
BEGIN
  SELECT result INTO v_result FROM admin_operations
   WHERE idempotency_key = p_idempotency_key
     AND operation = 'open_table' AND actor_id IS NOT DISTINCT FROM p_actor_id
     AND payload_hash = md5(p_table_id::text || ':' || COALESCE(p_customer_name,''));
  IF FOUND THEN RETURN v_result || jsonb_build_object('duplicate', true); END IF;
  IF EXISTS (SELECT 1 FROM admin_operations WHERE idempotency_key = p_idempotency_key) THEN
    RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE='P0001';
  END IF;

  SELECT * INTO v_table FROM tables WHERE id = p_table_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'table_not_found' USING ERRCODE='P0001'; END IF;
  IF v_table.current_order_id IS NOT NULL THEN
    SELECT * INTO v_order FROM orders WHERE id = v_table.current_order_id FOR UPDATE;
    IF FOUND AND v_order.status <> 'cancelled' AND v_order.closed_at IS NULL THEN
      RAISE EXCEPTION 'table_occupied' USING ERRCODE='P0001';
    END IF;
  END IF;

  INSERT INTO orders(
    user_id, customer_name, delivery_address, address, payment_method,
    delivery_type, total, subtotal, delivery_fee, status, table_id,
    source_channel, channel, payment_status
  ) VALUES (
    p_actor_id::text,
    COALESCE(NULLIF(p_customer_name,''), 'Mesa ' || v_table.number),
    '', '', 'cash', 'table', 0, 0, 0, 'pending', v_table.id,
    'table', 'table', 'not_required'
  ) RETURNING * INTO v_order;

  UPDATE tables SET status='occupied', current_order_id=v_order.id
   WHERE id=v_table.id RETURNING * INTO v_table;

  v_result := jsonb_build_object('table', to_jsonb(v_table), 'order', to_jsonb(v_order), 'duplicate', false);
  INSERT INTO admin_operations(idempotency_key, operation, actor_id, result, payload_hash)
  VALUES (p_idempotency_key, 'open_table', p_actor_id, v_result,
          md5(p_table_id::text || ':' || COALESCE(p_customer_name,'')))
  ON CONFLICT (idempotency_key) DO NOTHING;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION add_table_item_transaction(
  p_order_id UUID,
  p_product_id UUID,
  p_quantity INTEGER,
  p_actor_id UUID,
  p_idempotency_key TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_product products%ROWTYPE;
  v_price NUMERIC;
  v_result JSONB;
BEGIN
  SELECT result INTO v_result FROM admin_operations
   WHERE idempotency_key = p_idempotency_key
     AND operation = 'add_table_item' AND actor_id IS NOT DISTINCT FROM p_actor_id
     AND payload_hash = md5(p_order_id::text || ':' || p_product_id::text || ':' || p_quantity::text);
  IF FOUND THEN RETURN v_result || jsonb_build_object('duplicate', true); END IF;
  IF EXISTS (SELECT 1 FROM admin_operations WHERE idempotency_key = p_idempotency_key) THEN
    RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE='P0001';
  END IF;
  IF p_quantity < 1 OR p_quantity > 99 THEN
    RAISE EXCEPTION 'invalid_quantity' USING ERRCODE='P0001';
  END IF;

  SELECT * INTO v_order FROM orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.delivery_type <> 'table' OR v_order.closed_at IS NOT NULL
     OR v_order.status IN ('cancelled','delivered')
     OR NOT EXISTS (
       SELECT 1 FROM tables t
        WHERE t.id = v_order.table_id AND t.current_order_id = v_order.id
     ) THEN
    RAISE EXCEPTION 'table_order_not_open' USING ERRCODE='P0001';
  END IF;
  SELECT * INTO v_product FROM products WHERE id=p_product_id FOR UPDATE;
  IF NOT FOUND OR v_product.available=false THEN
    RAISE EXCEPTION 'product_unavailable' USING ERRCODE='P0001';
  END IF;
  IF COALESCE(v_product.track_stock,false)
     AND COALESCE(v_product.stock_quantity,0) < p_quantity THEN
    RAISE EXCEPTION 'insufficient_stock' USING ERRCODE='P0001';
  END IF;

  SELECT price INTO v_price FROM product_channel_prices
   WHERE product_id=p_product_id AND channel='table' AND available=true;
  v_price := COALESCE(v_price, v_product.price);

  INSERT INTO order_items(order_id, product_id, quantity, price, product_name, subtotal)
  VALUES (p_order_id, p_product_id, p_quantity, v_price, v_product.name,
          p_quantity * v_price);
  UPDATE products SET stock_quantity=stock_quantity-p_quantity, updated_at=NOW()
   WHERE id=p_product_id AND COALESCE(track_stock,false);
  UPDATE orders SET total = COALESCE((
      SELECT SUM(quantity * price) FROM order_items WHERE order_id = p_order_id
    ),0),
    subtotal = COALESCE((
      SELECT SUM(quantity * price) FROM order_items WHERE order_id = p_order_id
    ),0),
    updated_at=NOW()
   WHERE id=p_order_id RETURNING * INTO v_order;

  v_result := jsonb_build_object('order', to_jsonb(v_order), 'unit_price', v_price, 'duplicate', false);
  INSERT INTO admin_operations(idempotency_key, operation, actor_id, result, payload_hash)
  VALUES (p_idempotency_key, 'add_table_item', p_actor_id, v_result,
          md5(p_order_id::text || ':' || p_product_id::text || ':' || p_quantity::text))
  ON CONFLICT (idempotency_key) DO NOTHING;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION close_table_transaction(
  p_table_id UUID,
  p_expected_order_id UUID,
  p_payment_method TEXT,
  p_actor_id UUID,
  p_idempotency_key TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table tables%ROWTYPE;
  v_order orders%ROWTYPE;
  v_result JSONB;
BEGIN
  SELECT result INTO v_result FROM admin_operations
   WHERE idempotency_key = p_idempotency_key
     AND operation = 'close_table' AND actor_id IS NOT DISTINCT FROM p_actor_id
     AND payload_hash = md5(p_table_id::text || ':' || p_expected_order_id::text || ':' || p_payment_method);
  IF FOUND THEN RETURN v_result || jsonb_build_object('duplicate', true); END IF;
  IF EXISTS (SELECT 1 FROM admin_operations WHERE idempotency_key = p_idempotency_key) THEN
    RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE='P0001';
  END IF;
  IF p_payment_method NOT IN ('cash','card','pix') THEN
    RAISE EXCEPTION 'invalid_payment_method' USING ERRCODE='P0001';
  END IF;

  SELECT * INTO v_table FROM tables WHERE id=p_table_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'table_not_found' USING ERRCODE='P0001'; END IF;

  IF v_table.current_order_id IS NULL THEN
    SELECT * INTO v_order FROM orders WHERE id=p_expected_order_id FOR UPDATE;
    IF FOUND AND v_order.table_id=p_table_id AND v_order.closed_at IS NOT NULL THEN
      v_result := jsonb_build_object('table', to_jsonb(v_table), 'order', to_jsonb(v_order), 'duplicate', true);
      INSERT INTO admin_operations(idempotency_key, operation, actor_id, result, payload_hash)
      VALUES (p_idempotency_key, 'close_table', p_actor_id, v_result,
              md5(p_table_id::text || ':' || p_expected_order_id::text || ':' || p_payment_method))
      ON CONFLICT (idempotency_key) DO NOTHING;
      RETURN v_result;
    END IF;
    RAISE EXCEPTION 'table_not_occupied' USING ERRCODE='P0001';
  END IF;
  IF v_table.current_order_id <> p_expected_order_id THEN
    RAISE EXCEPTION 'table_order_changed' USING ERRCODE='P0001';
  END IF;

  SELECT * INTO v_order FROM orders WHERE id=p_expected_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.closed_at IS NOT NULL
     OR v_order.status IN ('cancelled','delivered') THEN
    RAISE EXCEPTION 'table_order_not_open' USING ERRCODE='P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = v_order.id) THEN
    RAISE EXCEPTION 'table_order_empty' USING ERRCODE='P0001';
  END IF;

  UPDATE orders
     SET total = COALESCE((
           SELECT SUM(quantity * price) FROM order_items WHERE order_id = v_order.id
         ),0),
         subtotal = COALESCE((
           SELECT SUM(quantity * price) FROM order_items WHERE order_id = v_order.id
         ),0),
         status='delivered', payment_method=p_payment_method,
         payment_status='paid', pix_status='paid',
         paid_at=COALESCE(paid_at,NOW()), pix_paid_at=COALESCE(pix_paid_at,NOW()),
         closed_at=NOW(), closed_by=p_actor_id, updated_at=NOW()
   WHERE id=v_order.id RETURNING * INTO v_order;
  UPDATE tables SET status='free', current_order_id=NULL
   WHERE id=v_table.id RETURNING * INTO v_table;

  v_result := jsonb_build_object('table', to_jsonb(v_table), 'order', to_jsonb(v_order), 'duplicate', false);
  INSERT INTO admin_operations(idempotency_key, operation, actor_id, result, payload_hash)
  VALUES (p_idempotency_key, 'close_table', p_actor_id, v_result,
          md5(p_table_id::text || ':' || p_expected_order_id::text || ':' || p_payment_method))
  ON CONFLICT (idempotency_key) DO NOTHING;
  RETURN v_result;
END;
$$;

-- RPCs só para service-role; navegador não executa direto.
REVOKE ALL ON FUNCTION create_order_transaction(JSONB,JSONB,JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION expire_pix_order(UUID,TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION mark_pix_order_paid(UUID,UUID,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION open_table_transaction(UUID,TEXT,UUID,TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION add_table_item_transaction(UUID,UUID,INTEGER,UUID,TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION close_table_transaction(UUID,UUID,TEXT,UUID,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_order_transaction(JSONB,JSONB,JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION expire_pix_order(UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION mark_pix_order_paid(UUID,UUID,TEXT,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION open_table_transaction(UUID,TEXT,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION add_table_item_transaction(UUID,UUID,INTEGER,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION close_table_transaction(UUID,UUID,TEXT,UUID,TEXT) TO service_role;

COMMIT;

-- Verificação somente leitura (resultado aparece no SQL Editor):
SELECT
  (SELECT COUNT(*) FROM orders) AS orders_total,
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema='public' AND table_name='orders'
             AND column_name='checkout_idempotency_key') AS has_checkout_key,
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema='public' AND table_name='orders'
             AND column_name='payment_status') AS has_payment_status,
  EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public' AND p.proname='create_order_transaction'
             AND pg_get_function_identity_arguments(p.oid)='p_order jsonb, p_items jsonb, p_coupon jsonb')
    AS has_create_order_rpc,
  EXISTS (SELECT 1 FROM information_schema.tables
           WHERE table_schema='public' AND table_name='payments') AS has_payments;
