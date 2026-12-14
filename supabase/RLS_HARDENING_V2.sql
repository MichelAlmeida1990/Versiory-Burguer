-- RLS_HARDENING_V2.sql — fecha tabelas abertas restantes (idempotente)
-- Leitura pública mantida só onde o cardápio/loja precisa.
-- Escrita direta do cliente: só admin (user_profiles.role='admin') ou dono (customers/user_profiles leitura própria).
-- API routes usam service-role (ignora RLS).

-- user_profiles: fim da autopromoção
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can manage profiles" ON user_profiles;
DROP POLICY IF EXISTS "User profiles are viewable by everyone" ON user_profiles;
DROP POLICY IF EXISTS "Anyone can update user profiles" ON user_profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON user_profiles;
CREATE POLICY "Users can view own profile" ON user_profiles FOR SELECT TO authenticated USING (id = auth.uid());
-- Sem política admin auto-referente (recursão RLS): gestão de perfis só via service-role/dashboard.

-- customers: PII só do dono ou admin
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can update customers" ON customers;
DROP POLICY IF EXISTS "Customers are viewable by everyone" ON customers;
DROP POLICY IF EXISTS "Customers view own" ON customers;
CREATE POLICY "Customers view own" ON customers FOR SELECT TO authenticated USING (id = auth.uid());
DROP POLICY IF EXISTS "Customers insert own" ON customers;
CREATE POLICY "Customers insert own" ON customers FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
DROP POLICY IF EXISTS "Customers update own" ON customers;
CREATE POLICY "Customers update own" ON customers FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
DROP POLICY IF EXISTS "Admins view customers" ON customers;
CREATE POLICY "Admins view customers" ON customers FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));

-- delivery_settings / delivery_zones: leitura pública, escrita admin
ALTER TABLE delivery_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated can manage settings" ON delivery_settings;
DROP POLICY IF EXISTS "Anyone can update delivery settings" ON delivery_settings;
DROP POLICY IF EXISTS "Admins manage delivery settings" ON delivery_settings;
CREATE POLICY "Admins manage delivery settings" ON delivery_settings FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
ALTER TABLE delivery_zones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can update delivery zones" ON delivery_zones;
DROP POLICY IF EXISTS "Anyone can delete delivery zones" ON delivery_zones;
DROP POLICY IF EXISTS "Admins manage delivery zones" ON delivery_zones;
CREATE POLICY "Admins manage delivery zones" ON delivery_zones FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));

-- categories / products / options / restaurant_settings: leitura pública, escrita admin
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can update categories" ON categories;
DROP POLICY IF EXISTS "Authenticated users can delete categories" ON categories;
DROP POLICY IF EXISTS "Admins manage categories" ON categories;
CREATE POLICY "Admins manage categories" ON categories FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage products" ON products;
CREATE POLICY "Admins manage products" ON products FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
ALTER TABLE product_options ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage options" ON product_options;
CREATE POLICY "Admins manage options" ON product_options FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
ALTER TABLE product_option_values ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage values" ON product_option_values;
CREATE POLICY "Admins manage values" ON product_option_values FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
ALTER TABLE restaurant_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage restaurant settings" ON restaurant_settings;
CREATE POLICY "Admins manage restaurant settings" ON restaurant_settings FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));

-- order_status_history / order_item_options: admin ou dono com token
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Order status history is viewable by everyone" ON order_status_history;
DROP POLICY IF EXISTS "Admins view status history" ON order_status_history;
CREATE POLICY "Admins view status history" ON order_status_history FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
DROP POLICY IF EXISTS "Customers view own status history" ON order_status_history;
CREATE POLICY "Customers view own status history" ON order_status_history FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM orders o WHERE o.id = order_status_history.order_id AND o.access_token::text = (current_setting('request.headers', true)::jsonb ->> 'x-order-token')));
ALTER TABLE order_item_options ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select item options" ON order_item_options;
DROP POLICY IF EXISTS "Admins view item options" ON order_item_options;
CREATE POLICY "Admins view item options" ON order_item_options FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
DROP POLICY IF EXISTS "Customers view own item options" ON order_item_options;
CREATE POLICY "Customers view own item options" ON order_item_options FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = order_item_options.order_item_id AND o.access_token::text = (current_setting('request.headers', true)::jsonb ->> 'x-order-token')));

-- tables (mesas): só admin
ALTER TABLE tables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Acesso Total Mesas" ON tables;
DROP POLICY IF EXISTS "Admins manage tables" ON tables;
CREATE POLICY "Admins manage tables" ON tables FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')) WITH CHECK (EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin'));
