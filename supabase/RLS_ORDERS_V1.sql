-- ============================================================================
-- RLS_ORDERS_V1.sql — Etapa 1.1 (P1 — Crítico)
-- Trava o acesso a pedidos no Supabase (Versiory-Burguer)
-- ============================================================================
--
-- COMO APLICAR: rodar no SQL Editor do Supabase (painel), no banco real.
-- O script é idempotente (pode rodar mais de uma vez).
--
-- O QUE MUDA
-- 1. Cria a coluna orders.access_token (UUID secreto por pedido, gerado na
--    criação). É o mecanismo de identidade do cliente decidido para esta
--    etapa (token por pedido; a auth de cliente da P4 — WhatsApp OTP /
--    Google — fica para depois).
-- 2. Derruba as políticas abertas de COMPLETO.sql em orders/order_items
--    (SELECT/INSERT/UPDATE com USING (true)) e as substitui por:
--      - SELECT para admin (user_profiles.role = 'admin');
--      - SELECT para o cliente dono, com o token do pedido no header
--        HTTP x-order-token (lido pela política via request.headers);
--      - NENHUMA política de INSERT/UPDATE/DELETE para anon/authenticated:
--        escrita só acontece via service-role nas API routes (padrão das
--        rotas admin). O service-role ignora o RLS.
-- 3. NÃO aplica o SECURITY_HARDENING.sql como correção: ele mantém
--    SELECT true em orders e UPDATE para qualquer authenticated. Este
--    script substitui as políticas de orders/order_items dele.
--
-- PRÉ-REQUISITOS ANTES DE APLICAR
-- - A tabela user_profiles precisa existir (a política de admin depende
--   dela). Se não existir no banco real, criar a tabela e o primeiro
--   admin antes de aplicar — senão nem o admin lê pedidos direto.
-- - O POST /api/orders precisa usar o cliente service-role (esta mudança
--   vai no mesmo PR que este SQL). Sem ela, a criação de pedidos quebra
--   quando este script for aplicado, porque o INSERT via anon passa a ser
--   negado.
-- - O front ainda precisa da parte do token: o checkout recebe o
--   access_token na resposta do POST e o guarda (localStorage); a página
--   de acompanhamento envia o token (header x-order-token nas leituras
--   diretas, ou ?token= na API). Sem isso, o cliente não lê os próprios
--   pedidos após a aplicação.
--
-- COMO VERIFICAR DEPOIS DE APLICAR (no SQL Editor, com a anon key)
-- - SELECT em orders de outro cliente (sem header) retorna vazio.
-- - UPDATE de status com a anon key é negado.
-- - SELECT com o header x-order-token do pedido retorna só aquele pedido.
-- - A criação de pedido pelo checkout continua funcionando.
-- ============================================================================

-- --------------------------------------------------------------------------
-- 1) Coluna do token por pedido (backfill automático: pedidos existentes
--    ganham um token gerado pelo DEFAULT)
-- --------------------------------------------------------------------------
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS access_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS orders_access_token_idx
  ON orders (access_token);

COMMENT ON COLUMN orders.access_token IS
  'Token secreto por pedido (Etapa 1.1). O cliente apresenta este token para ler os próprios pedidos; nunca expor em listagens públicas nem em logs.';

-- --------------------------------------------------------------------------
-- 2) Derruba as políticas abertas
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can create orders" ON orders;
DROP POLICY IF EXISTS "Orders are viewable by everyone" ON orders;
DROP POLICY IF EXISTS "Orders can be updated" ON orders;

DROP POLICY IF EXISTS "Anyone can create order items" ON order_items;
DROP POLICY IF EXISTS "Order items are viewable by everyone" ON order_items;

-- --------------------------------------------------------------------------
-- 3) Leitura: admin
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins can view orders" ON orders;
CREATE POLICY "Admins can view orders" ON orders
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
        AND user_profiles.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can view order items" ON order_items;
CREATE POLICY "Admins can view order items" ON order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
        AND user_profiles.role = 'admin'
    )
  );

-- --------------------------------------------------------------------------
-- 4) Leitura: cliente dono, com o token do pedido
--    O cliente envia o header HTTP x-order-token com o access_token do
--    pedido. Comparação em texto para não falhar com token malformado
--    (sem o header, ou com valor inválido, a comparação é NULL = negado).
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Customers can view own order with token" ON orders;
CREATE POLICY "Customers can view own order with token" ON orders
  FOR SELECT TO anon, authenticated
  USING (
    access_token::text =
      (current_setting('request.headers', true)::jsonb ->> 'x-order-token')
  );

DROP POLICY IF EXISTS "Customers can view own order items with token" ON order_items;
CREATE POLICY "Customers can view own order items with token" ON order_items
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM orders o
      WHERE o.id = order_items.order_id
        AND o.access_token::text =
          (current_setting('request.headers', true)::jsonb ->> 'x-order-token')
    )
  );

-- --------------------------------------------------------------------------
-- 5) Escrita: negada para anon/authenticated (documenta a intenção;
--    sem política já seria negado, mas o padrão do repo — ver as
--    políticas "No direct client ..." de products — é ser explícito).
--    Escrita só via service-role nas API routes.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "No direct client insert for orders" ON orders;
CREATE POLICY "No direct client insert for orders" ON orders
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS "No direct client update for orders" ON orders;
CREATE POLICY "No direct client update for orders" ON orders
  FOR UPDATE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "No direct client delete for orders" ON orders;
CREATE POLICY "No direct client delete for orders" ON orders
  FOR DELETE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "No direct client insert for order items" ON order_items;
CREATE POLICY "No direct client insert for order items" ON order_items
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS "No direct client update for order items" ON order_items;
CREATE POLICY "No direct client update for order items" ON order_items
  FOR UPDATE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "No direct client delete for order items" ON order_items;
CREATE POLICY "No direct client delete for order items" ON order_items
  FOR DELETE TO anon, authenticated USING (false);
