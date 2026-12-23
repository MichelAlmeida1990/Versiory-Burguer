-- Versiory Eats — Lote B P1 banco, auditoria 2026-12-23 (idempotente)
-- Grep no codigo (main 628bae6) antes de dropar: nenhuma funcao legada
-- abaixo e chamada pelo app; mesas/pedidos usam as *_transaction novas
-- via API com service_role (open/add/close_table_transaction,
-- create_order_transaction jsonb, mark_pix_order_paid, expire_pix_order).
-- coupons/coupon_redemptions/product_channel_prices so sao lidos no
-- servidor (supabaseAdmin); store_payment_settings/premises_settings/
-- delivery_settings/restaurant_settings/delivery_zones sem uso no codigo.
-- store_promotion_settings e lida anon pelo front so com
-- free_shipping_min/whatsapp_number/eta_* (lib/store-settings.ts):
-- recorte por coluna. categories/products/opcoes seguem leitura publica.
begin;

-- 1) Funcoes legadas com EXECUTE anon/authenticated (drop, sem uso):
--    mark_order_payment (rebaixar pago/forjar payments), expire_stale_orders,
--    audit_customer_action (forjar auditoria), create_order_rpc (frete do
--    cliente/customer arbitrario), associar_* , mesa legadas por UUID
--    (open/recalc/close/add/cancel/request_bill e overloads de sessao das
--    *_transaction), create_order_transaction longa (overload anon),
--    validate_coupon (oraculo + bug 'percentage' vs 'percent': 10% virava
--    R$10) e register_customer (squat de telefone, enumeracao).
drop function if exists public.mark_order_payment(uuid, text, text, text, numeric, jsonb);
drop function if exists public.expire_stale_orders(integer);
drop function if exists public.audit_customer_action(uuid, character varying, text, character varying, text);
drop function if exists public.create_order_rpc(jsonb);
drop function if exists public.associar_produtos_antigos_a_usuario(text);
drop function if exists public.associar_produtos_antigos_a_usuario_forcar(text);
drop function if exists public.open_table_session(uuid, text, text);
drop function if exists public.recalc_table_session(uuid);
drop function if exists public.close_table_session(uuid, text, text, numeric);
drop function if exists public.add_table_session_item(uuid, uuid, integer, jsonb, text);
drop function if exists public.add_table_item_transaction(uuid, uuid, integer, jsonb, text);
drop function if exists public.cancel_table_session_transaction(uuid);
drop function if exists public.close_table_transaction(uuid, text, text, boolean);
drop function if exists public.open_table_transaction(uuid, text, text);
drop function if exists public.request_table_bill_transaction(uuid);
drop function if exists public.create_order_transaction(text, text, text, text, jsonb, text, text, text, text, text, numeric, text, numeric);
drop function if exists public.validate_coupon(text, text, numeric);
drop function if exists public.register_customer(text, text, text, text, text);

-- Restantes (RPCs novas + triggers): EXECUTE so service_role.
-- Trigger nao exige EXECUTE do chamador, entao revogar nao quebra trigger.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- 2) SELECT publico fechado/recortado
drop policy if exists "store_payment_settings_select_public" on public.store_payment_settings;
revoke all on public.store_payment_settings from public, anon;
revoke all on public.store_payment_settings from authenticated;
grant select, insert, update, delete on public.store_payment_settings to authenticated; -- RLS: so admin

drop policy if exists "coupon_redemptions_public_read" on public.coupon_redemptions;
revoke all on public.coupon_redemptions from public, anon, authenticated; -- so service_role

drop policy if exists "coupons_public_read_active" on public.coupons;
revoke all on public.coupons from public, anon;
revoke all on public.coupons from authenticated;
grant select, insert, update, delete on public.coupons to authenticated; -- RLS: so admin

drop policy if exists "product_channel_prices_public_read" on public.product_channel_prices;
revoke all on public.product_channel_prices from public, anon;
revoke all on public.product_channel_prices from authenticated;
grant select, insert, update, delete on public.product_channel_prices to authenticated; -- RLS: so admin

-- settings: recorte por coluna no que o front le anon; resto fechado
revoke all on public.store_promotion_settings from public, anon, authenticated;
grant select (id, free_shipping_min, whatsapp_number, eta_min_minutes, eta_max_minutes)
  on public.store_promotion_settings to anon, authenticated;
grant insert, update, delete on public.store_promotion_settings to authenticated; -- RLS: so admin

drop policy if exists "premises_settings_public_read" on public.premises_settings;
revoke all on public.premises_settings from public, anon, authenticated;

drop policy if exists "Delivery settings are viewable by everyone" on public.delivery_settings;
drop policy if exists "Settings viewable by everyone" on public.delivery_settings;
revoke all on public.delivery_settings from public, anon;
revoke all on public.delivery_settings from authenticated;
grant select, insert, update, delete on public.delivery_settings to authenticated; -- RLS: so admin

drop policy if exists "Public can view restaurant settings" on public.restaurant_settings;
drop policy if exists "Restaurants can insert own settings" on public.restaurant_settings;
drop policy if exists "Restaurants can update own settings" on public.restaurant_settings;
revoke all on public.restaurant_settings from public, anon;
revoke all on public.restaurant_settings from authenticated;
grant select, insert, update, delete on public.restaurant_settings to authenticated; -- RLS: so admin

-- 3) INSERT true removido (customers/delivery_zones/order_status_history/
--    order_item_options/categories autenticado)
drop policy if exists "Anyone can create customers" on public.customers;
drop policy if exists "Anyone can create delivery zones" on public.delivery_zones;
drop policy if exists "Anyone can create order status history" on public.order_status_history;
drop policy if exists "Anyone can insert item options" on public.order_item_options;
drop policy if exists "Authenticated users can create categories" on public.categories;

-- customers: so o proprio autenticado, e so colunas seguras
-- (sem password_hash/total_orders/total_spent/document_id arbitrario no update;
--  avatar_url nao existia e o update de perfil do front falhava por isso)
alter table public.customers add column if not exists avatar_url text;
drop policy if exists "customers_insert_own" on public.customers;
drop policy if exists "customers_read_own" on public.customers;
drop policy if exists "customers_update_own" on public.customers;
revoke all on public.customers from public, anon, authenticated;
grant select (id, email, name, phone, document_id, is_active, avatar_url,
              default_address, default_city, default_complement,
              default_neighborhood, default_zip_code, created_at, updated_at)
  on public.customers to authenticated;
grant insert (id, email, name, phone, document_id, is_active, avatar_url,
              default_address, default_city, default_complement,
              default_neighborhood, default_zip_code)
  on public.customers to authenticated;
grant update (email, name, phone, is_active, avatar_url,
              default_address, default_city, default_complement,
              default_neighborhood, default_zip_code, updated_at)
  on public.customers to authenticated;

revoke all on public.delivery_zones from public, anon;
grant select on public.delivery_zones to anon;
revoke all on public.delivery_zones from authenticated;
grant select, insert, update, delete on public.delivery_zones to authenticated; -- RLS: so admin

revoke all on public.categories from public, anon;
grant select on public.categories to anon;
revoke all on public.categories from authenticated;
grant select, insert, update, delete on public.categories to authenticated; -- RLS: so admin

revoke insert, update, delete on public.order_status_history from public, anon, authenticated;
revoke insert, update, delete on public.order_item_options from public, anon, authenticated;

-- 4) UPDATE own com with_check (reatribuir dono passa a ser negado)
drop policy if exists "addresses_update_own" on public.customer_addresses;
create policy "addresses_update_own" on public.customer_addresses
  for update to authenticated
  using (customer_id = auth.uid())
  with check (customer_id = auth.uid());

drop policy if exists "preferences_update_own" on public.customer_preferences;
create policy "preferences_update_own" on public.customer_preferences
  for update to authenticated
  using (customer_id = auth.uid())
  with check (customer_id = auth.uid());

drop policy if exists "Users can update their own addresses" on public.user_addresses;
create policy "Users can update their own addresses" on public.user_addresses
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
-- customers: "Customers update own" ja tinha with_check (id = auth.uid())

-- 5) role operator (policies de mesa ja usavam, CHECK barrava) e
--    discount_type canonico percent/fixed com teto de 100%
alter table public.user_profiles drop constraint if exists user_profiles_role_check;
alter table public.user_profiles add constraint user_profiles_role_check
  check (role::text = any (array['admin','operator','kitchen','customer']));

alter table public.coupons drop constraint if exists coupons_discount_type_check;
alter table public.coupons add constraint coupons_discount_type_check
  check (discount_type = any (array['percent','fixed']));
alter table public.coupons drop constraint if exists coupons_percent_max_check;
alter table public.coupons add constraint coupons_percent_max_check
  check (discount_type <> 'percent' or discount_value <= 100);

alter table public.store_promotion_settings drop constraint if exists store_promotion_repurchase_type_check;
alter table public.store_promotion_settings add constraint store_promotion_repurchase_type_check
  check (repurchase_type is null or repurchase_type = any (array['percent','fixed']));

-- 6) Varredura de grants: anon nao escreve em nenhuma tabela publica
--    (escrita do cliente e autenticada; pedido/cupom/pagamento via API
--    service_role) e ninguem fora do dono tem TRUNCATE/TRIGGER/REFERENCES
--    (RLS nao se aplica a TRUNCATE).
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke insert, update, delete on public.%I from anon', t.tablename);
    execute format('revoke truncate, trigger, references on public.%I from public, anon, authenticated', t.tablename);
  end loop;
end $$;

-- 7) Default ACL: objeto futuro em public nao nasce aberto.
--    Tabela/funcao nova precisa de grant explicito na migration dela.
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema public
  grant all on tables to service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;
do $$
begin
  alter default privileges for role supabase_admin in schema public
    revoke all on tables from public, anon, authenticated;
  alter default privileges for role supabase_admin in schema public
    revoke all on sequences from public, anon, authenticated;
  alter default privileges for role supabase_admin in schema public
    revoke execute on functions from public, anon, authenticated;
exception when insufficient_privilege then
  raise notice 'sem privilegio p/ default ACL do supabase_admin (objetos do dashboard seguem o padrao Supabase)';
end $$;

commit;
