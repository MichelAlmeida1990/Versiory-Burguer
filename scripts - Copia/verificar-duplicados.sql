-- Verificar duplicações nas tabelas de opções
-- ============================================

-- 1. Verificar opções duplicadas por produto
SELECT 
    p.name as produto,
    po.name as opcao,
    COUNT(*) as quantidade,
    STRING_AGG(DISTINCT po.id::text, ', ') as ids_duplicados
FROM products p
JOIN product_options po ON p.id = po.product_id
GROUP BY p.id, p.name, po.name
HAVING COUNT(*) > 1
ORDER BY p.name, po.name;

-- 2. Verificar valores duplicados por opção
SELECT 
    p.name as produto,
    po.name as opcao,
    pov.name as valor,
    COUNT(*) as quantidade,
    STRING_AGG(DISTINCT pov.id::text, ', ') as ids_duplicados
FROM products p
JOIN product_options po ON p.id = po.product_id
JOIN product_option_values pov ON po.id = pov.option_id
GROUP BY p.id, p.name, po.id, po.name, pov.id, pov.name
HAVING COUNT(*) > 1
ORDER BY p.name, po.name, pov.name;

-- 3. Contar total de opções por produto
SELECT 
    p.name as produto,
    COUNT(po.id) as total_opcoes,
    COUNT(pov.id) as total_valores
FROM products p
LEFT JOIN product_options po ON p.id = po.product_id
LEFT JOIN product_option_values pov ON po.id = pov.option_id
WHERE p.name ILIKE '%pizza%' OR p.name ILIKE '%hamburguer%'
GROUP BY p.id, p.name
ORDER BY p.name;

-- 4. Verificar estrutura completa para um produto específico (ex: primeira pizza)
SELECT 
    p.name as produto,
    po.id as opcao_id,
    po.name as nome_opcao,
    po.type as tipo_opcao,
    pov.id as valor_id,
    pov.name as nome_valor,
    pov.price_modifier as preco_modificador
FROM products p
JOIN product_options po ON p.id = po.product_id
JOIN product_option_values pov ON po.id = pov.option_id
WHERE p.name ILIKE '%pizza%'
ORDER BY p.name, po.display_order, pov.display_order;
