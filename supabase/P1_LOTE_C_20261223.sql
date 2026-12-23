-- P1 LOTE C (API) — auditoria total 2026-12-23
-- Aditivo/compatível com a API atual em produção: colunas novas
-- nullable (gate desligado até a loja cadastrar), RPCs novas só
-- service_role, índice único de claim Pix, cupom com teto global e
-- vínculo dentro da transação, estorno confirmado pelo provedor.
-- Idempotente: pode reaplicar.

-- 1) Gate da loja (null = sem gate; não inventa fechamento/mínimo)
ALTER TABLE public.store_promotion_settings
  ADD COLUMN IF NOT EXISTS is_open BOOLEAN,
  ADD COLUMN IF NOT EXISTS opening_hours JSONB,
  ADD COLUMN IF NOT EXISTS min_order_value NUMERIC;

-- 2) Rate limit distribuído (chave = bucket:hash-do-IP, sem IP cru)
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limits FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.hit_api_rate_limit(
  p_key TEXT, p_limit INTEGER, p_window_seconds INTEGER
) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_window TIMESTAMPTZ := to_timestamp(
    floor(extract(epoch FROM NOW()) / GREATEST(p_window_seconds, 1))
    * GREATEST(p_window_seconds, 1)
  );
  v_hits INTEGER;
BEGIN
  INSERT INTO api_rate_limits (key, window_start, hits)
  VALUES (p_key, v_window, 1)
  ON CONFLICT (key, window_start)
  DO UPDATE SET hits = api_rate_limits.hits + 1
  RETURNING hits INTO v_hits;
  -- Limpeza oportunista de janelas velhas (barata, índice pela PK).
  DELETE FROM api_rate_limits
   WHERE window_start < NOW() - INTERVAL '1 day' AND key = p_key;
  RETURN v_hits <= GREATEST(p_limit, 1);
END;
$function$;
REVOKE ALL ON FUNCTION public.hit_api_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hit_api_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- 3) Claim atômico Pix: no máximo UMA cobrança pending por pedido.
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_pending_per_order_uidx
  ON public.payments (order_id) WHERE status = 'pending';

-- 4) Cancelamento genérico com restauração (dinheiro/cartão/Pix
-- pendente). Pago não cancela: devolve refund_required.
CREATE OR REPLACE FUNCTION public.cancel_order_restore(
  p_order_id UUID, p_reason TEXT DEFAULT 'cancelled'
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order orders%ROWTYPE;
  v_item RECORD;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;
  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('found', true, 'changed', false,
      'refund_required', true, 'order', to_jsonb(v_order));
  END IF;
  IF v_order.status IN ('delivered', 'cancelled')
     OR v_order.inventory_restored_at IS NOT NULL THEN
    RETURN jsonb_build_object('found', true, 'changed', false,
      'order', to_jsonb(v_order));
  END IF;

  FOR v_item IN
    SELECT product_id, SUM(quantity)::integer AS quantity
      FROM order_items WHERE order_id = p_order_id AND product_id IS NOT NULL
     GROUP BY product_id ORDER BY product_id
  LOOP
    UPDATE products
       SET stock_quantity = COALESCE(stock_quantity, 0) + v_item.quantity,
           updated_at = NOW()
     WHERE id = v_item.product_id AND COALESCE(track_stock, false);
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
         payment_status = CASE
           WHEN payment_status = 'pending'
             THEN CASE WHEN p_reason = 'cancelled' THEN 'cancelled' ELSE 'expired' END
           ELSE payment_status
         END,
         pix_status = CASE
           WHEN payment_status = 'pending'
             THEN CASE WHEN p_reason = 'cancelled' THEN 'cancelled' ELSE 'expired' END
           ELSE pix_status
         END,
         inventory_restored_at = NOW(),
         updated_at = NOW()
   WHERE id = p_order_id
   RETURNING * INTO v_order;

  INSERT INTO order_status_history (order_id, status)
  VALUES (p_order_id, 'cancelled');

  UPDATE tables SET status = 'free', current_order_id = NULL
   WHERE current_order_id = p_order_id;

  RETURN jsonb_build_object('found', true, 'changed', true,
    'order', to_jsonb(v_order));
END;
$function$;
REVOKE ALL ON FUNCTION public.cancel_order_restore(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_restore(UUID, TEXT) TO service_role;

-- 5) Estorno confirmado pelo Mercado Pago fecha o ciclo.
CREATE OR REPLACE FUNCTION public.mark_pix_order_refunded(
  p_order_id UUID, p_payment_id UUID, p_provider_status TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order orders%ROWTYPE;
  v_item RECORD;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;
  IF v_order.payment_status = 'refunded' THEN
    RETURN jsonb_build_object('found', true, 'changed', false,
      'order', to_jsonb(v_order));
  END IF;

  UPDATE payments
     SET status = 'refunded',
         provider_status = p_provider_status,
         audit = COALESCE(audit, '{}'::jsonb) || jsonb_build_object(
           'refunded_at', NOW(), 'refund_required', false),
         updated_at = NOW()
   WHERE id = p_payment_id AND order_id = p_order_id;

  -- Restaura estoque/cupom só se não entregue e ainda não restaurado.
  IF v_order.status <> 'delivered' AND v_order.inventory_restored_at IS NULL THEN
    FOR v_item IN
      SELECT product_id, SUM(quantity)::integer AS quantity
        FROM order_items WHERE order_id = p_order_id AND product_id IS NOT NULL
       GROUP BY product_id ORDER BY product_id
    LOOP
      UPDATE products
         SET stock_quantity = COALESCE(stock_quantity, 0) + v_item.quantity,
             updated_at = NOW()
       WHERE id = v_item.product_id AND COALESCE(track_stock, false);
    END LOOP;
    UPDATE coupon_redemptions
       SET restored_at = NOW()
     WHERE order_id = p_order_id AND restored_at IS NULL;
  END IF;

  UPDATE orders
     SET payment_status = 'refunded',
         pix_status = 'refunded',
         status = CASE WHEN status = 'delivered' THEN status ELSE 'cancelled' END,
         inventory_restored_at = CASE
           WHEN status = 'delivered' THEN inventory_restored_at
           ELSE COALESCE(inventory_restored_at, NOW())
         END,
         updated_at = NOW()
   WHERE id = p_order_id
   RETURNING * INTO v_order;

  RETURN jsonb_build_object('found', true, 'changed', true,
    'order', to_jsonb(v_order));
END;
$function$;
REVOKE ALL ON FUNCTION public.mark_pix_order_refunded(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_pix_order_refunded(UUID, UUID, TEXT) TO service_role;

-- 6) Pagamento tardio/órfão: marca refund_required no pagamento.
CREATE OR REPLACE FUNCTION public.mark_pix_order_paid(
  p_order_id UUID, p_payment_id UUID, p_external_id TEXT, p_provider_status TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_order orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('found', true, 'changed', false, 'order', to_jsonb(v_order));
  END IF;
  IF v_order.status = 'cancelled' OR v_order.payment_status IN ('expired','cancelled','refunded') THEN
    UPDATE payments SET
      provider_status = p_provider_status,
      audit = COALESCE(audit, '{}'::jsonb) || jsonb_build_object(
        'late_payment_at', NOW(), 'provider_status', p_provider_status,
        'refund_required', true, 'refund_reason', 'pagamento_orfao'),
      updated_at = NOW()
    WHERE id = p_payment_id;
    RETURN jsonb_build_object('found', true, 'changed', false, 'late', true,
      'refund_required', true, 'order', to_jsonb(v_order));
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
$function$;
REVOKE ALL ON FUNCTION public.mark_pix_order_paid(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_pix_order_paid(UUID, UUID, TEXT, TEXT) TO service_role;

-- 7) create_order_transaction com teto global + vínculo do cupom
-- (corpo idêntico ao atual, só o bloco do cupom ganha as checagens).
CREATE OR REPLACE FUNCTION public.create_order_transaction(p_order jsonb, p_items jsonb, p_coupon jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- Lote C: vínculo de telefone + teto global, sob o FOR UPDATE
    -- da linha do cupom (corrida não fura o teto).
    IF NULLIF(p_coupon->>'phone','') IS NULL THEN
      RAISE EXCEPTION 'coupon_unavailable' USING ERRCODE = 'P0001';
    END IF;
    IF v_coupon.bound_phone IS NOT NULL
       AND regexp_replace(v_coupon.bound_phone, '\D', '', 'g') <> p_coupon->>'phone' THEN
      RAISE EXCEPTION 'coupon_unavailable' USING ERRCODE = 'P0001';
    END IF;
    IF v_coupon.max_uses IS NOT NULL THEN
      SELECT COUNT(*) INTO v_coupon_uses FROM coupon_redemptions
       WHERE coupon_id = v_coupon.id AND restored_at IS NULL;
      IF v_coupon_uses >= v_coupon.max_uses THEN
        RAISE EXCEPTION 'coupon_limit_reached' USING ERRCODE = 'P0001';
      END IF;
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
$function$;
REVOKE ALL ON FUNCTION public.create_order_transaction(JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_transaction(JSONB, JSONB, JSONB) TO service_role;
