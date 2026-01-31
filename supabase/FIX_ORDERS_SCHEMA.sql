-- ========================================================
-- SCHEMA FIX: Ajuste na tabela orders
-- ========================================================
-- 1. Adicionar coluna delivery_type
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS delivery_type VARCHAR(50) DEFAULT 'delivery' CHECK (delivery_type IN ('delivery', 'pickup'));
-- 2. Tornar user_id opcional (pode ser pedido de visitante)
ALTER TABLE orders
ALTER COLUMN user_id DROP NOT NULL;
-- 3. Garantir que as colunas de cliente existam (já devem existir, mas melhor prevenir)
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS customer_name VARCHAR(255);
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(50);
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS customer_email VARCHAR(255);
-- 4. Re-aplicar políticas de RLS para garantir acesso
DROP POLICY IF EXISTS "Anyone can create orders" ON orders;
CREATE POLICY "Anyone can create orders" ON orders FOR
INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Orders are viewable by everyone" ON orders;
CREATE POLICY "Orders are viewable by everyone" ON orders FOR
SELECT USING (true);