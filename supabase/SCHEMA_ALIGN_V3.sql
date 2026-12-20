-- ============================================================================
-- SCHEMA_ALIGN_V3.sql — Versiory Eats (reconciliação)
--
-- Por que existe: a SCHEMA_ALIGN_V2 (PR #21, mergeada) nunca persistiu no
-- banco — a 1ª aplicação fez rollback (linha 128) e a 2ª foi substituída
-- pelo agente de navegador por outro desenho (checkout_key, subtotal,
-- notes, payments com amount/raw, RPCs create_order_rpc/mark_order_payment).
-- Schema atual extraído via Management API em 2026-12-20
-- (__tests__/fixtures/current-schema-2026-12-20.json).
--
-- Esta migration é ADITIVA e idempotente: nenhum DROP TABLE/COLUMN, não
-- apaga dados, não liga Pix (chave continua MP_PIX_ENABLED na Vercel).
-- Ela adiciona só o que falta p/ o contrato do código em produção e
-- espelha os dois desenhos (checkout_idempotency_key<->checkout_key,
-- payment_expires_at<->pix_expires_at, paid_at<->pix_paid_at,
-- payments.amount_cents<->amount, external_id<->provider_payment_id,
-- audit<->raw). Aplicar via API/CLI do Supabase, NÃO colando no SQL
-- Editor pelo navegador (foi assim que a V2 foi substituída).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1) orders: colunas que faltam + backfill/normalização das atuais.
--    Já existem: payment_status (default 'unpaid', NOT NULL), source_channel,
--    external_order_id, checkout_key, subtotal, notes, cancellation_reason.
-- ----------------------------------------------------------------------------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_idempotency_key TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS closed_by UUID;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS inventory_restored_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_payment_reconcile_at TIMESTAMPTZ;

UPDATE orders SET checkout_idempotency_key = checkout_key
 WHERE checkout_idempotency_key IS NULL AND checkout_key IS NOT NULL;
UPDATE orders SET payment_expires_at = pix_expires_at
 WHERE payment_expires_at IS NULL AND pix_expires_at IS NOT NULL;
UPDATE orders SET paid_at = pix_paid_at
 WHERE paid_at IS NULL AND pix_paid_at IS NOT NULL;
UPDATE orders SET source_channel = CASE
    WHEN order_origin IN ('own','table','admin','ifood','99food','keeta')
      THEN order_origin
    WHEN delivery_type = 'table' THEN 'table'
    ELSE 'own' END
 WHERE source_channel IS NULL OR source_channel = '';
-- Normaliza payment_status ('unpaid' do desenho substituído) p/ o conjunto
-- do código, sem tocar em quem já está num valor válido.
UPDATE orders SET payment_status = CASE
    WHEN pix_status IN ('paid','pending','expired','cancelled','refunded')
      THEN pix_status
    WHEN payment_method = 'pix' AND status <> 'cancelled' THEN 'pending'
    ELSE 'not_required' END
 WHERE payment_status IS NULL OR payment_status IN ('unpaid','');
ALTER TABLE orders ALTER COLUMN payment_status SET DEFAULT 'not_required';

-- Checks existentes podem rejeitar os valores do código (ex.: 'unpaid' era
-- o default). Recria só os checks de payment_status/source_channel/
-- delivery_type com o conjunto do código; nenhum dado é apagado.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid='public.orders'::regclass AND contype='c'
              AND (pg_get_constraintdef(oid) LIKE '%payment_status%'
                OR pg_get_constraintdef(oid) LIKE '%source_channel%'
                OR pg_get_constraintdef(oid) LIKE '%delivery_type%')
  LOOP
    EXECUTE format('ALTER TABLE orders DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE orders ADD CONSTRAINT orders_payment_status_check
  CHECK (payment_status IN ('not_required','pending','paid','expired','cancelled','refunded'));
ALTER TABLE orders ADD CONSTRAINT orders_source_channel_check
  CHECK (source_channel IS NULL OR source_channel IN ('own','table','admin','ifood','99food','keeta'));
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM orders
                  WHERE delivery_type NOT IN ('delivery','pickup','table')) THEN
    ALTER TABLE orders ADD CONSTRAINT orders_delivery_type_check
      CHECK (delivery_type IN ('delivery','pickup','table'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS orders_checkout_idempotency_uidx
  ON orders(checkout_idempotency_key)
  WHERE checkout_idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS orders_external_channel_uidx
  ON orders(source_channel, external_order_id)
  WHERE external_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_pix_expiry_idx
  ON orders(payment_status, payment_expires_at)
  WHERE payment_status = 'pending';

-- user_id precisa aceitar NULL (RPC não confia em identidade do navegador)
-- e access_token precisa de default (RPC não o insere).
DO $$
DECLARE v_nullable TEXT; v_default TEXT; v_type TEXT;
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
END $$;

-- ----------------------------------------------------------------------------
-- 2) coupon_redemptions: restored_at (expiração devolve o cupom uma vez).
-- ----------------------------------------------------------------------------
ALTER TABLE coupon_redemptions ADD COLUMN IF NOT EXISTS restored_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS coupon_redemptions_coupon_phone_idx
  ON coupon_redemptions(coupon_id, phone);

-- ----------------------------------------------------------------------------
-- 3) product_channel_prices já existe (id, product_id, channel, price):
--    falta available (código lê) e unicidade product_id+channel.
-- ----------------------------------------------------------------------------
ALTER TABLE product_channel_prices ADD COLUMN IF NOT EXISTS available BOOLEAN NOT NULL DEFAULT true;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM product_channel_prices
                  GROUP BY product_id, channel HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS product_channel_prices_product_channel_uidx
      ON product_channel_prices(product_id, channel);
  END IF;
END $$;
ALTER TABLE product_channel_prices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage channel prices" ON product_channel_prices;
CREATE POLICY "Admins manage channel prices" ON product_channel_prices
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
-- Sem leitura pública: preço de marketplace não vaza para o cliente.

-- ----------------------------------------------------------------------------
-- 4) payments já existe em outro desenho (amount, provider, method, raw,
--    idempotency_key): adiciona as colunas do código, backfill e trigger
--    de espelho. O código insere sem amount/provider/method/status, então
--    amount ganha default e o trigger sincroniza os dois lados.
-- ----------------------------------------------------------------------------
ALTER TABLE payments ADD COLUMN IF NOT EXISTS attempt INTEGER NOT NULL DEFAULT 1;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS amount_cents INTEGER;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'BRL';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS external_reference TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_status TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS audit JSONB NOT NULL DEFAULT '{}'::jsonb;
UPDATE payments SET amount_cents = ROUND(amount * 100)::integer
 WHERE amount_cents IS NULL AND amount IS NOT NULL;
UPDATE payments SET external_id = provider_payment_id
 WHERE external_id IS NULL AND provider_payment_id IS NOT NULL;
UPDATE payments SET audit = raw
 WHERE (audit IS NULL OR audit = '{}'::jsonb) AND raw IS NOT NULL;
ALTER TABLE payments ALTER COLUMN amount SET DEFAULT 0;

DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid='public.payments'::regclass AND contype='c'
              AND (pg_get_constraintdef(oid) LIKE '%status%'
                OR pg_get_constraintdef(oid) LIKE '%method%')
  LOOP
    EXECUTE format('ALTER TABLE payments DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('pending','paid','expired','cancelled','refunded','failed'));
ALTER TABLE payments ADD CONSTRAINT payments_method_check
  CHECK (method = 'pix');
ALTER TABLE payments ADD CONSTRAINT payments_attempt_check CHECK (attempt > 0);
ALTER TABLE payments ADD CONSTRAINT payments_currency_check CHECK (currency = 'BRL');

CREATE OR REPLACE FUNCTION payments_sync_mirror() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.amount_cents IS NOT NULL THEN
    NEW.amount := NEW.amount_cents / 100.0;
  ELSIF NEW.amount IS NOT NULL THEN
    NEW.amount_cents := ROUND(NEW.amount * 100)::integer;
  END IF;
  NEW.external_id := COALESCE(NEW.external_id, NEW.provider_payment_id);
  NEW.provider_payment_id := COALESCE(NEW.provider_payment_id, NEW.external_id);
  NEW.audit := COALESCE(NULLIF(NEW.audit, '{}'::jsonb), NEW.raw, '{}'::jsonb);
  NEW.raw := COALESCE(NEW.raw, NEW.audit);
  NEW.provider := COALESCE(NULLIF(NEW.provider,''), 'mercado_pago');
  NEW.method := COALESCE(NULLIF(NEW.method,''), 'pix');
  NEW.status := COALESCE(NULLIF(NEW.status,''), 'pending');
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS payments_sync_mirror_trg ON payments;
CREATE TRIGGER payments_sync_mirror_trg
  BEFORE INSERT OR UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION payments_sync_mirror();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM payments GROUP BY order_id, attempt HAVING COUNT(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS payments_order_attempt_uidx
      ON payments(order_id, attempt);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS payments_external_reference_uidx
  ON payments(external_reference) WHERE external_reference IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_idempotency_uidx
  ON payments(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_external_id_uidx
  ON payments(provider, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_order_idx ON payments(order_id, created_at DESC);
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins view payments" ON payments;
CREATE POLICY "Admins view payments" ON payments
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
-- Escrita só service-role (API), nunca pelo navegador.

-- ----------------------------------------------------------------------------
-- 5) admin_operations (idempotência das operações de mesa) não existe.
-- ----------------------------------------------------------------------------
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
-- 6) RPCs do código (assinaturas atuais são de outro desenho), gravando
--    o espelho: source_channel<->order_origin, payment_status<->pix_status,
--    payment_expires_at<->pix_expires_at, paid_at<->pix_paid_at,
--    checkout_idempotency_key<->checkout_key, total<->subtotal.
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
    payment_expires_at, pix_expires_at, checkout_idempotency_key,
    checkout_key, subtotal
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
    NULLIF(p_order->>'checkout_idempotency_key',''),
    NULLIF(p_order->>'checkout_idempotency_key',''),
    COALESCE((p_order->>'total')::numeric,0) + COALESCE((p_order->>'discount')::numeric,0)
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
  UPDATE orders SET subtotal = COALESCE((
      SELECT SUM(quantity * price) FROM order_items WHERE order_id = p_order_id
    ),0), total = COALESCE((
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
     SET subtotal = COALESCE((
           SELECT SUM(quantity * price) FROM order_items WHERE order_id = v_order.id
         ),0),
         total = COALESCE((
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

-- Verificação somente leitura:
SELECT
  (SELECT COUNT(*) FROM orders) AS orders_total,
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema='public' AND table_name='orders'
             AND column_name='checkout_idempotency_key') AS has_checkout_idempotency_key,
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema='public' AND table_name='orders'
             AND column_name='payment_expires_at') AS has_payment_expires_at,
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema='public' AND table_name='payments'
             AND column_name='amount_cents') AS has_amount_cents,
  EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema='public' AND table_name='product_channel_prices'
             AND column_name='available') AS has_channel_available,
  EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public' AND p.proname='create_order_transaction'
             AND pg_get_function_identity_arguments(p.oid)='p_order jsonb, p_items jsonb, p_coupon jsonb')
    AS has_create_order_rpc,
  EXISTS (SELECT 1 FROM information_schema.tables
           WHERE table_schema='public' AND table_name='admin_operations') AS has_admin_operations;
