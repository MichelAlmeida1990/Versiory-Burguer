-- ========================================================
-- SCRIPT DE CRIAÇÃO: Tabelas de Opcionais de Produtos
-- ========================================================
-- 1. Tabela de Opções (ex: Tamanho, Borda, Adicionais)
CREATE TABLE IF NOT EXISTS product_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    type VARCHAR(20) DEFAULT 'single' CHECK (type IN ('single', 'multiple')),
    required BOOLEAN DEFAULT false,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
-- 2. Tabela de Valores das Opções (ex: Média, Grande, Catupiry, Bacon)
CREATE TABLE IF NOT EXISTS product_option_values (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    option_id UUID REFERENCES product_options(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    price_modifier DECIMAL(10, 2) DEFAULT 0.00,
    display_order INTEGER DEFAULT 0,
    available BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
-- 3. Tabela para salvar as opções selecionadas em um pedido
CREATE TABLE IF NOT EXISTS order_item_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_item_id UUID REFERENCES order_items(id) ON DELETE CASCADE,
    option_id UUID REFERENCES product_options(id) ON DELETE
    SET NULL,
        option_value_id UUID REFERENCES product_option_values(id) ON DELETE
    SET NULL,
        name VARCHAR(255),
        value_name VARCHAR(255),
        price_modifier DECIMAL(10, 2) DEFAULT 0.00,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
-- 4. Índices para performance
CREATE INDEX IF NOT EXISTS idx_product_options_product ON product_options(product_id);
CREATE INDEX IF NOT EXISTS idx_product_option_values_option ON product_option_values(option_id);
CREATE INDEX IF NOT EXISTS idx_order_item_options_item ON order_item_options(order_item_id);
-- 5. Hardening de Segurança (RLS)
ALTER TABLE product_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_option_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item_options ENABLE ROW LEVEL SECURITY;
-- Políticas para product_options
DROP POLICY IF EXISTS "Anyone can view product options" ON product_options;
CREATE POLICY "Anyone can view product options" ON product_options FOR
SELECT USING (true);
DROP POLICY IF EXISTS "Admins can manage product options" ON product_options;
CREATE POLICY "Admins can manage product options" ON product_options FOR ALL TO authenticated USING (true);
-- Políticas para product_option_values
DROP POLICY IF EXISTS "Anyone can view option values" ON product_option_values;
CREATE POLICY "Anyone can view option values" ON product_option_values FOR
SELECT USING (true);
DROP POLICY IF EXISTS "Admins can manage option values" ON product_option_values;
CREATE POLICY "Admins can manage option values" ON product_option_values FOR ALL TO authenticated USING (true);
-- Políticas para order_item_options
DROP POLICY IF EXISTS "Anyone can view selection" ON order_item_options;
CREATE POLICY "Anyone can view selection" ON order_item_options FOR
SELECT USING (true);
DROP POLICY IF EXISTS "Anyone can create selection" ON order_item_options;
CREATE POLICY "Anyone can create selection" ON order_item_options FOR
INSERT WITH CHECK (true);
-- 6. Trigger para updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column() RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = NOW();
RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS update_product_options_updated_at ON product_options;
CREATE TRIGGER update_product_options_updated_at BEFORE
UPDATE ON product_options FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS update_product_option_values_updated_at ON product_option_values;
CREATE TRIGGER update_product_option_values_updated_at BEFORE
UPDATE ON product_option_values FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();