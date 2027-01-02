-- Versiory Eats: correção de políticas abertas (2027-01-01). Idempotente.
-- Não apaga dados: só políticas e permissões.
--
-- Como o app grava:
--   * products: o painel admin faz UPDATE direto do navegador (authenticated).
--     A escrita continua liberada, mas só para user_profiles.role = 'admin'.
--   * opções, pedidos e itens: escrita só pelas rotas app/api (service_role,
--     que ignora RLS). O navegador perde insert/update/delete.
--   * cardápio (products/categories/opções): leitura pública mantida.

-- CONFERÊNCIA (ANTES): rode só esta consulta primeiro e guarde o resultado.
select tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname='public' order by tablename;

begin;

-- 1) user_profiles: sem isto qualquer conta se promove a admin e todas as
--    regras abaixo perdem o efeito.
alter table public.user_profiles enable row level security;
DROP POLICY IF EXISTS "Authenticated users can manage profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Anyone can create user profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Anyone can update user profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "User profiles are viewable by everyone" ON public.user_profiles;

-- 2) Opções de produto
DROP POLICY IF EXISTS "Admins can manage product options" ON public.product_options;
DROP POLICY IF EXISTS "Anyone can create product options" ON public.product_options;
DROP POLICY IF EXISTS "Anyone can update product options" ON public.product_options;
DROP POLICY IF EXISTS "Admins can manage option values" ON public.product_option_values;
DROP POLICY IF EXISTS "Anyone can create product option values" ON public.product_option_values;
DROP POLICY IF EXISTS "Anyone can update product option values" ON public.product_option_values;

-- 3) Pedidos e itens
DROP POLICY IF EXISTS "Authenticated users can update orders" ON public.orders;
DROP POLICY IF EXISTS "Authenticated users can delete orders" ON public.orders;
DROP POLICY IF EXISTS "Authenticated users can create orders" ON public.orders;
DROP POLICY IF EXISTS "Orders can be updated" ON public.orders;
DROP POLICY IF EXISTS "Orders can be deleted" ON public.orders;
DROP POLICY IF EXISTS "Anyone can create orders" ON public.orders;
DROP POLICY IF EXISTS "Orders are viewable by everyone" ON public.orders;
DROP POLICY IF EXISTS "Anyone can create order items" ON public.order_items;
DROP POLICY IF EXISTS "Order items are viewable by everyone" ON public.order_items;

-- 4) Produtos e categorias
DROP POLICY IF EXISTS "Anyone can create products" ON public.products;
DROP POLICY IF EXISTS "Anyone can update products" ON public.products;
DROP POLICY IF EXISTS "Anyone can delete products" ON public.products;
DROP POLICY IF EXISTS "Authenticated users can create categories" ON public.categories;
DROP POLICY IF EXISTS "Authenticated users can update categories" ON public.categories;
DROP POLICY IF EXISTS "Authenticated users can delete categories" ON public.categories;

-- 5) Tabelas que podem não existir neste banco
do $$
begin
  if to_regclass('public.order_item_options') is not null then
    alter table public.order_item_options enable row level security;
    DROP POLICY IF EXISTS "Anyone can view selection" ON public.order_item_options;
    DROP POLICY IF EXISTS "Anyone can create selection" ON public.order_item_options;
    DROP POLICY IF EXISTS "Anyone can insert item options" ON public.order_item_options;
    DROP POLICY IF EXISTS "Public select item options" ON public.order_item_options;
    DROP POLICY IF EXISTS "Order item options are viewable by everyone" ON public.order_item_options;
    DROP POLICY IF EXISTS "Anyone can create order item options" ON public.order_item_options;
    DROP POLICY IF EXISTS "Anyone can update order item options" ON public.order_item_options;
  end if;
  if to_regclass('public.tables') is not null then
    alter table public.tables enable row level security;
    DROP POLICY IF EXISTS "Permitir admin gerenciar mesas" ON public.tables;
    DROP POLICY IF EXISTS "Permitir leitura pública de mesas" ON public.tables;
    DROP POLICY IF EXISTS "Acesso Total Mesas" ON public.tables;
  end if;
  if to_regclass('public.delivery_settings') is not null then
    DROP POLICY IF EXISTS "Authenticated can manage settings" ON public.delivery_settings;
  end if;
end $$;

-- 6) Variantes com outros nomes: políticas que só exigem "estar logado" (ou
--    nada). Escrita cai em todas as tabelas do app; leitura cai em pedidos,
--    dados pessoais, cupons, configurações e registros internos. Checagens de admin, dono ou token não casam.
do $$
declare
  p record;
  aberta constant text[] := array[
    'true',
    'auth.role=''authenticated''',
    '''authenticated''=auth.role',
    'auth.uidisnotnull',
    'auth.emailisnotnull',
    'auth.jwt->>''role''=''authenticated'''
  ];
begin
  for p in
    select tablename, policyname from (
      select tablename, policyname, cmd,
        -- expressão sem espaços, parênteses, casts e "select ... as x"
        regexp_replace(regexp_replace(lower(
          case when cmd = 'INSERT' then coalesce(with_check, 'true') else coalesce(qual, 'true') end
        ), '\mas (role|uid|email|jwt)\M', '', 'g'), '\mselect\M|::text|::name|\s|\(|\)', '', 'g') as expr
      from pg_policies
      where schemaname = 'public'
        and permissive = 'PERMISSIVE'
        and roles && array['public','anon','authenticated']::name[]
    ) as pol
    where expr = any (aberta)
      and (
        (cmd <> 'SELECT' and tablename in (
          'categories','products','product_options','product_option_values','product_channel_prices',
          'orders','order_items','order_item_options','order_status_history','order_reviews','payments',
          'tables','user_profiles','customers','customer_addresses','customer_audit','customer_favorites',
          'customer_preferences','customer_sessions','user_addresses','coupons','coupon_redemptions',
          'delivery_settings','delivery_zones','delivery_areas','restaurant_settings','premises_settings',
          'store_payment_settings','store_promotion_settings','admin_operations','api_rate_limits','incidents'))
        -- leitura aberta cai em tudo que não é cardápio nem leitura pública
        -- de propósito (store_promotion_settings e delivery_areas, seção 6b)
        or tablename in (
          'orders','order_items','order_item_options','order_status_history','payments','user_profiles',
          'tables','customers','customer_addresses','user_addresses',
          'customer_audit','customer_favorites','customer_preferences','customer_sessions',
          'coupons','coupon_redemptions','order_reviews','product_channel_prices',
          'delivery_settings','delivery_zones','restaurant_settings','premises_settings',
          'store_payment_settings','admin_operations','api_rate_limits','incidents')
      )
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 6b) Liga RLS em toda tabela de negócio que exista. Em tabela de cliente sem
--     nenhuma política, cria antes a regra de dono para o perfil não quebrar.
do $$
declare
  r record;
  t text;
begin
  for r in
    select * from (values
      ('customers','id'), ('customer_addresses','customer_id'), ('customer_audit','customer_id'),
      ('customer_favorites','customer_id'), ('customer_preferences','customer_id'),
      ('customer_sessions','customer_id'), ('user_addresses','user_id')
    ) as v(tbl, col)
  loop
    if to_regclass('public.' || r.tbl) is not null and not exists (
      select 1 from pg_policies where schemaname='public' and tablename=r.tbl
    ) then
      execute format('create policy %I on public.%I for all to authenticated using (%I = auth.uid()) with check (%I = auth.uid())',
        'Owner access', r.tbl, r.col, r.col);
    end if;
  end loop;

  foreach t in array array[
    'delivery_settings','delivery_zones','delivery_areas','restaurant_settings','premises_settings',
    'store_payment_settings','store_promotion_settings','coupons','coupon_redemptions',
    'product_channel_prices','payments','order_reviews','order_status_history','admin_operations',
    'api_rate_limits','incidents','customers','customer_addresses','customer_audit',
    'customer_favorites','customer_preferences','customer_sessions','user_addresses'
  ]
  loop
    if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname='public' and c.relname=t and c.relkind in ('r','p')) then
      execute format('alter table public.%I enable row level security', t);
    end if;
  end loop;

  -- Lidas pelo navegador sem login. delivery_settings não é lida pelo app.
  for r in
    select * from (values
      ('store_promotion_settings', 'Promotion settings are viewable by everyone', 'true'),
      ('delivery_areas', 'delivery_areas_public_read_active', 'true')
    ) as v(tbl, pol, cond)
  loop
    if to_regclass('public.' || r.tbl) is not null and not exists (
      select 1 from pg_policies where schemaname='public' and tablename=r.tbl
        and cmd='SELECT' and roles && array['public','anon']::name[]
    ) then
      execute format('create policy %I on public.%I for select using (%s)', r.pol, r.tbl, r.cond);
    end if;
  end loop;
end $$;

alter table public.products enable row level security;
alter table public.categories enable row level security;
alter table public.product_options enable row level security;
alter table public.product_option_values enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- 7) Cada usuário lê o próprio perfil (a checagem de admin depende disso)
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public'
      and tablename='user_profiles' and policyname='Users can view own profile') then
    create policy "Users can view own profile" on public.user_profiles
      for select to authenticated using (id = auth.uid());
  end if;
end $$;

-- 8) Admin: escrita no cardápio e mesas; leitura de pedidos (painel/cozinha)
do $$
declare
  r record;
  admin_check constant text :=
    'exists (select 1 from public.user_profiles where id = auth.uid() and role = ''admin'')';
begin
  for r in
    select * from (values
      ('products', 'Admins manage products'),
      ('categories', 'Admins manage categories'),
      ('tables', 'Admins manage tables'),
      ('delivery_settings', 'Admins manage delivery settings'),
      ('delivery_zones', 'Admins manage delivery zones'),
      ('delivery_areas', 'Admins manage delivery areas'),
      ('restaurant_settings', 'Admins manage restaurant settings'),
      ('premises_settings', 'Admins manage premises settings'),
      ('store_payment_settings', 'Admins manage payment settings'),
      ('store_promotion_settings', 'Admins manage promotion settings'),
      ('coupons', 'Admins manage coupons'),
      ('product_channel_prices', 'Admins manage channel prices')
    ) as v(tbl, pol)
  loop
    if to_regclass('public.' || r.tbl) is not null and not exists (
      select 1 from pg_policies where schemaname='public' and tablename=r.tbl and policyname=r.pol
    ) then
      execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)',
        r.pol, r.tbl, admin_check, admin_check);
    end if;
  end loop;

  for r in
    select * from (values
      ('orders', 'Admins can view orders'),
      ('order_items', 'Admins can view order items'),
      ('order_item_options', 'Admins view item options')
    ) as v(tbl, pol)
  loop
    if to_regclass('public.' || r.tbl) is not null and not exists (
      select 1 from pg_policies where schemaname='public' and tablename=r.tbl and policyname=r.pol
    ) then
      execute format('create policy %I on public.%I for select to authenticated using (%s)',
        r.pol, r.tbl, admin_check);
    end if;
  end loop;
end $$;

-- 9) Cliente lê o próprio pedido com o token (header x-order-token)
do $$
begin
  if not exists (select 1 from information_schema.columns
      where table_schema='public' and table_name='orders' and column_name='access_token') then
    return;
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
      and tablename='orders' and policyname='Customers can view own order with token') then
    create policy "Customers can view own order with token" on public.orders
      for select to anon, authenticated
      using (access_token::text = (current_setting('request.headers', true)::jsonb ->> 'x-order-token'));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
      and tablename='order_items' and policyname='Customers can view own order items with token') then
    create policy "Customers can view own order items with token" on public.order_items
      for select to anon, authenticated
      using (exists (select 1 from public.orders o where o.id = order_items.order_id
        and o.access_token::text = (current_setting('request.headers', true)::jsonb ->> 'x-order-token')));
  end if;
  if to_regclass('public.order_item_options') is not null and not exists (
      select 1 from pg_policies where schemaname='public'
      and tablename='order_item_options' and policyname='Customers view own item options') then
    create policy "Customers view own item options" on public.order_item_options
      for select to anon, authenticated
      using (exists (select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
        where oi.id = order_item_options.order_item_id
        and o.access_token::text = (current_setting('request.headers', true)::jsonb ->> 'x-order-token')));
  end if;
end $$;

-- 10) Leitura pública do cardápio: cria se não houver SELECT liberado
--     (política de admin FOR ALL não conta)
do $$
declare r record;
begin
  for r in
    select * from (values
      ('products', 'Public menu read'),
      ('categories', 'Public menu read'),
      ('product_options', 'Public menu read'),
      ('product_option_values', 'Public menu read')
    ) as v(tbl, pol)
  loop
    if not exists (select 1 from pg_policies where schemaname='public' and tablename=r.tbl
        and cmd='SELECT' and qual='true' and roles && array['public','anon']::name[]) then
      execute format('create policy %I on public.%I for select using (true)', r.pol, r.tbl);
    end if;
  end loop;
end $$;

grant select on public.products, public.categories, public.product_options,
  public.product_option_values to anon, authenticated;

-- 11) Permissões de tabela (segunda barreira, além da RLS)
revoke insert, update, delete, truncate on public.products from public, anon;
revoke insert, update, delete, truncate on
  public.product_options, public.product_option_values,
  public.orders, public.order_items, public.user_profiles
  from public, anon, authenticated;
do $$
begin
  if to_regclass('public.order_item_options') is not null then
    revoke insert, update, delete, truncate on public.order_item_options from public, anon, authenticated;
  end if;
end $$;

commit;

-- CONFERÊNCIA (DEPOIS): compare com o resultado de antes.
select tablename, policyname, cmd, roles, qual, with_check from pg_policies where schemaname='public' order by tablename;
