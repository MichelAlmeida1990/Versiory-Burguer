-- Limpar duplicações nas tabelas de opções
-- ============================================

-- 1. Identificar e remover duplicações em product_options
-- Mantém apenas o registro mais recente para cada produto+nome

WITH dedup_options AS (
    SELECT 
        id,
        ROW_NUMBER() OVER (
            PARTITION BY product_id, name 
            ORDER BY created_at DESC
        ) as rn
    FROM product_options
)
DELETE FROM product_options 
WHERE id IN (
    SELECT id FROM dedup_options WHERE rn > 1
);

-- 2. Identificar e remover duplicações em product_option_values
-- Mantém apenas o registro mais recente para cada opção+nome

WITH dedup_values AS (
    SELECT 
        id,
        ROW_NUMBER() OVER (
            PARTITION BY option_id, name 
            ORDER BY created_at DESC
        ) as rn
    FROM product_option_values
)
DELETE FROM product_option_values 
WHERE id IN (
    SELECT id FROM dedup_values WHERE rn > 1
);

-- 3. Verificar resultado
SELECT 
    'product_options' as tabela,
    COUNT(*) as total_registros
FROM product_options

UNION ALL

SELECT 
    'product_option_values' as tabela,
    COUNT(*) as total_registros
FROM product_option_values;

-- 4. Mostrar opções por produto (para verificação)
SELECT 
    p.name as produto,
    COUNT(DISTINCT po.id) as opcoes_unicas,
    COUNT(DISTINCT pov.id) as valores_unicos
FROM products p
LEFT JOIN product_options po ON p.id = po.product_id
LEFT JOIN product_option_values pov ON po.id = pov.option_id
WHERE p.name ILIKE '%pizza%' OR p.name ILIKE '%hamburguer%'
GROUP BY p.id, p.name
ORDER BY p.name;
