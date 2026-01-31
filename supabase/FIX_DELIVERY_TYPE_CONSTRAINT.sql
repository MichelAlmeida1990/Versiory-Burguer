-- ========================================================
-- FIX: Atualizar constraint de delivery_type para incluir 'table'
-- ========================================================
-- 1. Remover o constraint antigo
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_delivery_type_check;
-- 2. Adicionar novo constraint com 'table' incluído
ALTER TABLE orders
ADD CONSTRAINT orders_delivery_type_check CHECK (delivery_type IN ('delivery', 'pickup', 'table'));
-- 3. Verificar se a coluna existe e tem o tipo correto
ALTER TABLE orders
ALTER COLUMN delivery_type TYPE VARCHAR(50);
-- 4. Definir valor padrão
ALTER TABLE orders
ALTER COLUMN delivery_type
SET DEFAULT 'delivery';
-- Verificação: Mostrar a estrutura da coluna
SELECT column_name,
    data_type,
    column_default,
    is_nullable
FROM information_schema.columns
WHERE table_name = 'orders'
    AND column_name = 'delivery_type';