-- ============================================
-- ADICIONAR CAMPOS FALTANTES NA TABELA PRODUCTS
-- ============================================

-- Adicionar campo has_options para indicar se produto tem opções
ALTER TABLE products 
ADD COLUMN IF NOT EXISTS has_options BOOLEAN DEFAULT false;

-- Adicionar campo restaurant_id para multi-tenant
ALTER TABLE products 
ADD COLUMN IF NOT EXISTS restaurant_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Atualizar produtos que já têm opções para has_options = true
UPDATE products 
SET has_options = true 
WHERE id IN (
    SELECT DISTINCT po.product_id 
    FROM product_options po 
    WHERE po.product_id IS NOT NULL
);

-- Mostrar resultado
SELECT 
    p.name,
    p.has_options,
    COUNT(po.id) as options_count
FROM products p
LEFT JOIN product_options po ON p.id = po.product_id
GROUP BY p.id, p.name, p.has_options
ORDER BY p.name;
