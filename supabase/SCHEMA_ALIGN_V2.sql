-- ============================================================================
-- SCHEMA_ALIGN_V2.sql — Versiory Eats (corrigida contra o schema REAL)
--
-- Schema real extraído de information_schema em 2026-12-19
-- (Supabase hibtybvsryravqmqozne, 20 pedidos). A primeira versão desta
-- migration foi escrita contra um diagnóstico errado do banco e falhou
-- na linha 128 (column "address" does not exist), com rollback total:
-- nada foi aplicado e os 20 pedidos ficaram intactos.
--
-- Realidade: orders JÁ tem user_id, delivery_address, customer_email,
-- discount, access_token, repurchase_coupon_code, payment_channel,
-- pix_status/pix_provider/pix_payment_id/pix_qr_code(_base64)/
-- pix_ticket_url/pix_expires_at/pix_paid_at/pix_amount, table_session_id,
-- order_origin, service_fee. tables/coupons/products/order_items/
-- order_item_options/customers/store_payment_settings/
-- store_promotion_settings/order_reviews/order_status_history já batem
-- com o código. Faltam só:
--   * colunas de orders: source_channel, external_order_id,
--     payment_status, payment_expires_at, paid_at, closed_at, closed_by,
--     inventory_restored_at, checkout_idempotency_key,
--     last_payment_reconcile_at;
--   * coupon_redemptions.restored_at;
--   * tabelas payments, product_channel_prices, admin_operations;
--   * TODAS as RPCs do código (nenhuma existe no banco).
--
-- Regras: ADITIVA (nenhum DROP TABLE/COLUMN), idempotente, não liga Pix
-- (a chave continua MP_PIX_ENABLED na Vercel). RPCs gravam também o
-- espelho real (pix_status/pix_expires_at/pix_paid_at/order_origin/
-- payment_channel) para relatórios antigos lerem o mesmo pedido.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1) orders: só as colunas que faltam + backfill das reais.
-- ----------------------------------------------------------------------------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_channel TEXT DEFAULT 'own';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS external_order_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'not_required';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS closed_by UUID;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS inventory_restored_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_idempotency_key TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_payment_reconcile_at TIMESTAMPTZ;

UPDATE orders SET source_channel = CASE
    WHEN order_origin IN ('own','table','admin','ifood','99food','keeta')
      THEN order_origin
    WHEN delivery_type = 'table' THEN 'table'
    ELSE 'own' END
 WHERE source_channel IS NULL OR source_channel = 'own';
UPDATE orders SET payment_status = CASE
    WHEN pix_status IN ('paid','pending','expired','cancelled','refunded')
      THEN pix_status
    WHEN payment_method = 'pix' AND status <> 'cancelled' THEN 'pending'
    ELSE 'not_required' END
 WHERE payment_status IS NULL OR payment_status = 'not_required';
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

-- Premissas de tipo/NOT NULL que o JSON de colunas não mostra, protegidas:
--  * user_id existe, tipo desconhecido; a RPC insere NULL (pedido do canal
--    próprio não confia em identidade do navegador) -> precisa aceitar NULL.
--  * access_token existe; a RPC não o insere -> precisa de default.
--  * delivery_type precisa aceitar 'table' (mesa) além de delivery/pickup.
DO $$
DECLARE
  v_nullable TEXT;
  v_default  TEXT;
  v_type     TEXT;
BEGIN
  SELECT is_nullable INTO v_nullable FROM information_schema.columns
   WHERE table_schema='public' AND table_name='orders' AND column_name='user_id';
  IF v_nullable = 'NO' THEN
    ALTER TABLE orders ALTER COLUMN user_id DROP NOT NULL;
  END IF;

  SELECT column_default, data_type INTO v_default, v_type
    FROM information_schema.columns
   WHERE table_schema='public' AND table_name='orders' AND column_name='access_token';
  IF v_default IS NULL THEN
    IF v_type = 'uuid' THEN
      ALTER TABLE orders ALTER COLUMN access_token SET DEFAULT gen_random_uuid();
    ELSIF v_type IN ('text','character varying') THEN
      ALTER TABLE orders ALTER COLUMN access_token SET DEFAULT gen_random_uuid()::text;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE conname='orders_delivery_type_check'
                AND conrelid='public.orders'::regclass)
     AND NOT EXISTS (SELECT 1 FROM orders
                      WHERE delivery_type NOT IN ('delivery','pickup','table')) THEN
    ALTER TABLE orders DROP CONSTRAINT orders_delivery_type_check;
    ALTER TABLE orders ADD CONSTRAINT orders_delivery_type_check
      CHECK (delivery_type IN ('delivery','pickup','table'));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2) coupon_redemptions: restored_at (expiração devolve o cupom uma vez).
-- ----------------------------------------------------------------------------
ALTER TABLE coupon_redemptions ADD COLUMN IF NOT EXISTS restored_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS coupon_redemptions_coupon_phone_idx
  ON coupon_redemptions(coupon_id, phone);

-- ----------------------------------------------------------------------------
-- 3) Tabelas que faltam: preço por canal, pagamentos, idempotência admin.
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
ALTER TABLE admin_operations ENABLE ROW LEVEL SECURITY;
-- Sem políticas: só service-role.

-- ----------------------------------------------------------------------------
-- 4) RPCs do código (nenhuma existe hoje), gravando o espelho real:
--    source_channel<->order_origin, payment_status<->pix_status,
--    payment_expires_at<->pix_expires_at, paid_at<->pix_paid_at.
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
  v_source TEXT := COALESCE(NULLIF(p_order->>'source_channel',''),'own');
  v_pay_status TEXT := COALESCE(NULLIF(p_order->>'payment_status',''),'not_required');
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
    IF NOT FOUND OR COALESCE(v_coupon.active, true) = false
       OR (v_coupon.starts_at IS NOT NULL AND v_coupon.starts_at > NOW())
       OR (v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < NOW()) THEN
      RAISE EXCEPTION 'coupon_unavailable' USING ERRCODE = 'P0001';
    END IF;
    IF v_coupon.max_uses_per_phone IS NOT NULL THEN
      IF NULLIF(p_coupon->>'phone','') IS NULL THEN
        RAISE EXCEPTION 'coupon_unavailable' USING ERRCODE = 'P0001';
      END IF;
      SELECT COUNT(*) INTO v_coupon_uses FROM coupon_redemptions
       WHERE coupon_id = v_coupon.id
         AND phone = p_coupon->>'phone'
         AND restored_at IS NULL;
      IF v_coupon_uses >= v_coupon.max_uses_per_phone THEN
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

  INSERT INTO orders (
    user_id, customer_name, customer_phone, customer_email,
    delivery_address, payment_method, delivery_type,
    total, delivery_fee, status, table_id, coupon_code, discount,
    source_channel, order_origin, payment_channel,
    payment_status, pix_status, pix_amount,
    payment_expires_at, pix_expires_at, checkout_idempotency_key
  ) VALUES (
    NULL,
    NULLIF(p_order->>'customer_name',''),
    NULLIF(p_order->>'customer_phone',''),
    NULLIF(p_order->>'customer_email',''),
    COALESCE(p_order->>'delivery_address',''),
    p_order->>'payment_method',
    p_order->>'delivery_type',
    (p_order->>'total')::numeric,
    COALESCE((p_order->>'delivery_fee')::numeric,0),
    COALESCE(NULLIF(p_order->>'status',''),'pending'),
    NULLIF(p_order->>'table_id','')::uuid,
    NULLIF(p_order->>'coupon_code',''),
    COALESCE((p_order->>'discount')::numeric,0),
    v_source,
    v_source,
    CASE WHEN v_source = 'own' THEN 'online' ELSE v_source END,
    v_pay_status,
    CASE WHEN v_pay_status = 'not_required' THEN NULL ELSE v_pay_status END,
    CASE WHEN p_order->>'payment_method' = 'pix'
         THEN (p_order->>'total')::numeric ELSE NULL END,
    NULLIF(p_order->>'payment_expires_at','')::timestamptz,
    NULLIF(p_order->>'payment_expires_at','')::timestamptz,
    NULLIF(p_order->>'checkout_idempotency_key','')
  ) RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items,'[]'::jsonb))
  LOOP
    INSERT INTO order_items(order_id, product_id, quantity, price, observations)
    VALUES (
      v_order.id,
      (v_item->>'product_id')::uuid,
      (v_item->>'quantity')::integer,
      (v_item->>'price')::numeric,
      NULLIF(v_item->>'observations','')
    ) RETURNING id INTO v_order_item_id;

    FOR v_option IN SELECT * FROM jsonb_array_elements(COALESCE(v_item->'options','[]'::jsonb))
    LOOP
      INSERT INTO order_item_options(
        order_item_id, option_id, option_value_id, name, value_name, price_modifier
      ) VALUES (
        v_order_item_id,
        NULLIF(v_option->>'option_id','')::uuid,
        NULLIF(v_option->>'option_value_id','')::uuid,
        NULLIF(v_option->>'name',''),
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
    INSERT INTO coupon_redemptions(coupon_id, phone, order_id)
    SELECT (p_coupon->>'coupon_id')::uuid, p_coupon->>'phone', v_order.id
     WHERE NOT EXISTS (
       SELECT 1 FROM coupon_redemptions WHERE order_id = v_order.id
     );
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
    user_id, customer_name, delivery_address, payment_method,
    delivery_type, total, delivery_fee, status, table_id,
    source_channel, order_origin, payment_channel, payment_status
  ) VALUES (
    p_actor_id,
    COALESCE(NULLIF(p_customer_name,''), 'Mesa ' || v_table.number),
    '', 'cash', 'table', 0, 0, 'pending', v_table.id,
    'table', 'table', 'table', 'not_required'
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

  INSERT INTO order_items(order_id, product_id, quantity, price)
  VALUES (p_order_id, p_product_id, p_quantity, v_price);
  UPDATE products SET stock_quantity=stock_quantity-p_quantity, updated_at=NOW()
   WHERE id=p_product_id AND COALESCE(track_stock,false);
  UPDATE orders SET total = COALESCE((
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
         status='delivered', payment_method=p_payment_method,
         payment_status='paid',
         pix_status = CASE WHEN p_payment_method='pix' THEN 'paid' ELSE pix_status END,
         paid_at=COALESCE(paid_at,NOW()),
         pix_paid_at = CASE WHEN p_payment_method='pix'
                            THEN COALESCE(pix_paid_at,NOW()) ELSE pix_paid_at END,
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
