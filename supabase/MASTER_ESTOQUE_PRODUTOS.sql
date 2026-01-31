-- ============================================================
-- SCRIPT MESTRE: ESTOQUE + OPÇÕES DE PRODUTOS (UNIFICADO)
-- ============================================================
-- 1. ADICIONAR COLUNAS DE CONTROLE DE ESTOQUE
-- ------------------------------------------------------------
ALTER TABLE products
ADD COLUMN IF NOT EXISTS stock_quantity INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS track_stock BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS low_stock_threshold INTEGER DEFAULT 5;
-- 2. INICIALIZAR ESTOQUE (Exemplo: 100 unidades para tudo que for rastreável)
-- ------------------------------------------------------------
UPDATE products
SET stock_quantity = 100,
    track_stock = true
WHERE stock_quantity = 0;
-- 3. INSERIR OPÇÕES PARA TODOS OS PRODUTOS (Lógica migrada do script anterior)
-- ------------------------------------------------------------
-- [PIZZAS]
-- Opção: Tamanho
INSERT INTO product_options (product_id, name, type, required, display_order)
SELECT id,
    'Tamanho',
    'single',
    true,
    1
FROM products
WHERE LOWER(name) LIKE '%pizza%'
    AND NOT EXISTS (
        SELECT 1
        FROM product_options po
        WHERE po.product_id = products.id
            AND po.name = 'Tamanho'
    );
-- Valores Tamanho
INSERT INTO product_option_values (
        option_id,
        name,
        price_modifier,
        display_order,
        available
    )
SELECT po.id,
    v.name,
    v.price,
    v.ord,
    true
FROM product_options po
    JOIN products p ON p.id = po.product_id,
    (
        VALUES ('Pequena (4 fatias)', 0.00, 1),
            ('Média (6 fatias)', 5.00, 2),
            ('Grande (8 fatias)', 10.00, 3),
            ('Família (12 fatias)', 18.00, 4)
    ) as v(name, price, ord)
WHERE po.name = 'Tamanho'
    AND LOWER(p.name) LIKE '%pizza%'
    AND NOT EXISTS (
        SELECT 1
        FROM product_option_values pov
        WHERE pov.option_id = po.id
            AND pov.name = v.name
    );
-- [HAMBÚRGUERES]
-- Opção: Tamanho (Carne)
INSERT INTO product_options (product_id, name, type, required, display_order)
SELECT id,
    'Tamanho',
    'single',
    true,
    1
FROM products
WHERE (
        LOWER(name) LIKE '%hambúrguer%'
        OR LOWER(name) LIKE '%burger%'
    )
    AND NOT EXISTS (
        SELECT 1
        FROM product_options po
        WHERE po.product_id = products.id
            AND po.name = 'Tamanho'
    );
-- Valores Tamanho (Burgers)
INSERT INTO product_option_values (
        option_id,
        name,
        price_modifier,
        display_order,
        available
    )
SELECT po.id,
    v.name,
    v.price,
    v.ord,
    true
FROM product_options po
    JOIN products p ON p.id = po.product_id,
    (
        VALUES ('Simples (1 hambúrguer)', 0.00, 1),
            ('Duplo (2 hambúrgueres)', 8.00, 2),
            ('Triplo (3 hambúrgueres)', 15.00, 3)
    ) as v(name, price, ord)
WHERE po.name = 'Tamanho'
    AND (
        LOWER(p.name) LIKE '%hambúrguer%'
        OR LOWER(p.name) LIKE '%burger%'
    )
    AND NOT EXISTS (
        SELECT 1
        FROM product_option_values pov
        WHERE pov.option_id = po.id
            AND pov.name = v.name
    );
-- [BEBIDAS]
-- Opção: Tamanho
INSERT INTO product_options (product_id, name, type, required, display_order)
SELECT id,
    'Tamanho',
    'single',
    true,
    1
FROM products
WHERE (
        LOWER(name) LIKE '%refrigerante%'
        OR LOWER(name) LIKE '%suco%'
        OR LOWER(name) LIKE '%bebida%'
    )
    AND NOT EXISTS (
        SELECT 1
        FROM product_options po
        WHERE po.product_id = products.id
            AND po.name = 'Tamanho'
    );
-- Valores Tamanho (Bebidas)
INSERT INTO product_option_values (
        option_id,
        name,
        price_modifier,
        display_order,
        available
    )
SELECT po.id,
    v.name,
    v.price,
    v.ord,
    true
FROM product_options po
    JOIN products p ON p.id = po.product_id,
    (
        VALUES ('300ml (lata)', 0.00, 1),
            ('500ml (garrafa)', 2.00, 2),
            ('1L (garrafa)', 4.00, 3),
            ('2L (garrafa)', 6.00, 4)
    ) as v(name, price, ord)
WHERE po.name = 'Tamanho'
    AND (
        LOWER(p.name) LIKE '%refrigerante%'
        OR LOWER(p.name) LIKE '%suco%'
        OR LOWER(p.name) LIKE '%bebida%'
    )
    AND NOT EXISTS (
        SELECT 1
        FROM product_option_values pov
        WHERE pov.option_id = po.id
            AND pov.name = v.name
    );
-- [ADICIONAIS GERAIS]
-- Hamburgueres
INSERT INTO product_options (product_id, name, type, required, display_order)
SELECT id,
    'Adicionais',
    'multiple',
    false,
    2
FROM products
WHERE (
        LOWER(name) LIKE '%hambúrguer%'
        OR LOWER(name) LIKE '%burger%'
    )
    AND NOT EXISTS (
        SELECT 1
        FROM product_options po
        WHERE po.product_id = products.id
            AND po.name = 'Adicionais'
    );
INSERT INTO product_option_values (
        option_id,
        name,
        price_modifier,
        display_order,
        available
    )
SELECT po.id,
    v.name,
    v.price,
    v.ord,
    true
FROM product_options po
    JOIN products p ON p.id = po.product_id,
    (
        VALUES ('Bacon', 3.00, 1),
            ('Ovo', 2.00, 2),
            ('Queijo Extra', 2.50, 3),
            ('Cebola Caramelizada', 1.50, 4)
    ) as v(name, price, ord)
WHERE po.name = 'Adicionais'
    AND (
        LOWER(p.name) LIKE '%hambúrguer%'
        OR LOWER(p.name) LIKE '%burger%'
    )
    AND NOT EXISTS (
        SELECT 1
        FROM product_option_values pov
        WHERE pov.option_id = po.id
            AND pov.name = v.name
    );
-- ============================================================
-- SCRIPT FINALIZADO
-- ============================================================