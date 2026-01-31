-- Criar tabela de mesas
CREATE TABLE IF NOT EXISTS tables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    number INTEGER NOT NULL,
    status VARCHAR(20) DEFAULT 'free',
    -- free, occupied, attention
    current_order_id UUID REFERENCES orders(id),
    restaurant_id UUID REFERENCES auth.users(id),
    -- No futuro para multi-tenancy
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    -- Garantir que o numero da mesa seja único por restaurante (opcional por enquanto)
    UNIQUE(number)
);
-- Ativar RLS
ALTER TABLE tables ENABLE ROW LEVEL SECURITY;
-- Politicas RLS (Acesso publico para leitura, admin para escrita)
CREATE POLICY "Permitir leitura pública de mesas" ON tables FOR
SELECT USING (true);
CREATE POLICY "Permitir admin gerenciar mesas" ON tables FOR ALL USING (true);
-- Simplificado para o dev
-- Inserir algumas mesas para teste inicial
INSERT INTO tables (number, status)
VALUES (1, 'free'),
    (2, 'free'),
    (3, 'free'),
    (4, 'free'),
    (5, 'free') ON CONFLICT (number) DO NOTHING;
-- Adicionar coluna table_id na tabela de pedidos se não existir
DO $$ BEGIN IF NOT EXISTS (
    SELECT 1
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = 'orders'
        AND COLUMN_NAME = 'table_id'
) THEN
ALTER TABLE orders
ADD COLUMN table_id UUID REFERENCES tables(id);
END IF;
END $$;