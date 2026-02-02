-- ========================================================
-- SECURITY HARDENING SCRIPT (V3 - Single Tenant)
-- Addresses Supabase Database Linter Warnings & Ensures Public Access
-- ========================================================
-- 1. FIX MUTABLE SEARCH PATHS IN FUNCTIONS
ALTER FUNCTION public.update_updated_at_column()
SET search_path = public;
DO $$ BEGIN IF EXISTS (
    SELECT 1
    FROM pg_proc
    WHERE proname = 'associar_produtos_antigos_a_usuario'
) THEN ALTER FUNCTION public.associar_produtos_antigos_a_usuario(text)
SET search_path = public;
END IF;
IF EXISTS (
    SELECT 1
    FROM pg_proc
    WHERE proname = 'associar_produtos_antigos_a_usuario_forcar'
) THEN ALTER FUNCTION public.associar_produtos_antigos_a_usuario_forcar(text)
SET search_path = public;
END IF;
IF EXISTS (
    SELECT 1
    FROM pg_proc
    WHERE proname = 'update_customer_stats'
) THEN ALTER FUNCTION public.update_customer_stats()
SET search_path = public;
END IF;
END $$;
-- 2. TIGHTEN OVERLY PERMISSIVE RLS POLICIES
-- 2.1 CATEGORIES
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can create categories" ON categories;
DROP POLICY IF EXISTS "Restaurant owners can create categories" ON categories;
DROP POLICY IF EXISTS "Authenticated users can create categories" ON categories;
CREATE POLICY "Authenticated users can create categories" ON categories FOR
INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Anyone can update categories" ON categories;
DROP POLICY IF EXISTS "Restaurant owners can update categories" ON categories;
DROP POLICY IF EXISTS "Authenticated users can update categories" ON categories;
CREATE POLICY "Authenticated users can update categories" ON categories FOR
UPDATE TO authenticated USING (true);
DROP POLICY IF EXISTS "Anyone can delete categories" ON categories;
DROP POLICY IF EXISTS "Restaurant owners can delete categories" ON categories;
DROP POLICY IF EXISTS "Authenticated users can delete categories" ON categories;
CREATE POLICY "Authenticated users can delete categories" ON categories FOR DELETE TO authenticated USING (true);
DROP POLICY IF EXISTS "Categories are viewable by everyone" ON categories;
CREATE POLICY "Categories are viewable by everyone" ON categories FOR
SELECT USING (true);
-- 2.2 PRODUCTS
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can create products" ON products;
DROP POLICY IF EXISTS "Restaurant owners can create products" ON products;
DROP POLICY IF EXISTS "Authenticated users can create products" ON products;
-- Disallow direct client inserts; use server-side admin endpoints with service role key
DROP POLICY IF EXISTS "No direct client insert for products" ON products;
CREATE POLICY "No direct client insert for products" ON products FOR
INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "Anyone can update products" ON products;
DROP POLICY IF EXISTS "Restaurant owners can update products" ON products;
DROP POLICY IF EXISTS "Authenticated users can update products" ON products;
-- Disallow direct client updates; use server-side admin endpoints
DROP POLICY IF EXISTS "No direct client update for products" ON products;
CREATE POLICY "No direct client update for products" ON products FOR
UPDATE TO authenticated USING (false);
DROP POLICY IF EXISTS "Anyone can delete products" ON products;
DROP POLICY IF EXISTS "Restaurant owners can delete products" ON products;
DROP POLICY IF EXISTS "Authenticated users can delete products" ON products;
-- Disallow direct client deletes; use server-side admin endpoints
DROP POLICY IF EXISTS "No direct client delete for products" ON products;
CREATE POLICY "No direct client delete for products" ON products FOR DELETE TO authenticated USING (false);
DROP POLICY IF EXISTS "Products are viewable by everyone" ON products;
CREATE POLICY "Products are viewable by everyone" ON products FOR
SELECT USING (true);
-- 2.3 ORDERS
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can create orders" ON orders;
DROP POLICY IF EXISTS "Authenticated users can create orders" ON orders;
CREATE POLICY "Anyone can create orders" ON orders FOR
INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Orders can be updated" ON orders;
DROP POLICY IF EXISTS "Restaurant owners can update their orders" ON orders;
DROP POLICY IF EXISTS "Authenticated users can update orders" ON orders;
CREATE POLICY "Authenticated users can update orders" ON orders FOR
UPDATE TO authenticated USING (true);
DROP POLICY IF EXISTS "Orders can be deleted" ON orders;
DROP POLICY IF EXISTS "Restaurant owners can delete their orders" ON orders;
DROP POLICY IF EXISTS "Authenticated users can delete orders" ON orders;
CREATE POLICY "Authenticated users can delete orders" ON orders FOR DELETE TO authenticated USING (true);
DROP POLICY IF EXISTS "Orders are viewable by everyone" ON orders;
CREATE POLICY "Orders are viewable by everyone" ON orders FOR
SELECT USING (true);
-- 2.4 ORDER ITEMS
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can create order items" ON order_items;
CREATE POLICY "Anyone can create order items" ON order_items FOR
INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Order items are viewable by everyone" ON order_items;
CREATE POLICY "Order items are viewable by everyone" ON order_items FOR
SELECT USING (true);
-- 2.5 OTHER TABLES
DO $$ BEGIN IF EXISTS (
    SELECT 1
    FROM pg_tables
    WHERE tablename = 'delivery_settings'
) THEN EXECUTE 'ALTER TABLE delivery_settings ENABLE ROW LEVEL SECURITY';
EXECUTE 'DROP POLICY IF EXISTS "Anyone can create delivery settings" ON delivery_settings';
EXECUTE 'DROP POLICY IF EXISTS "Authenticated can manage settings" ON delivery_settings';
EXECUTE 'CREATE POLICY "Authenticated can manage settings" ON delivery_settings FOR ALL TO authenticated USING (true)';
EXECUTE 'DROP POLICY IF EXISTS "Settings viewable by everyone" ON delivery_settings';
EXECUTE 'CREATE POLICY "Settings viewable by everyone" ON delivery_settings FOR SELECT USING (true)';
END IF;
IF EXISTS (
    SELECT 1
    FROM pg_tables
    WHERE tablename = 'user_profiles'
) THEN EXECUTE 'ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY';
EXECUTE 'DROP POLICY IF EXISTS "Anyone can create user profiles" ON user_profiles';
EXECUTE 'DROP POLICY IF EXISTS "Authenticated users can manage profiles" ON user_profiles';
EXECUTE 'CREATE POLICY "Authenticated users can manage profiles" ON user_profiles FOR ALL TO authenticated USING (true)';
END IF;
END $$;