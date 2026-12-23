-- Versiory Eats — limpeza 2026-12-23 (idempotente, aditiva)
-- 1) delivery_areas era a unica tabela publica sem RLS (0 linhas em 23/12).
--    Leitura publica so de areas ativas (taxa por bairro e dado de vitrine);
--    escrita so admin, mesmo padrao de categories/products.
-- 2) store_payment_settings.pix_enabled estava false com Pix ligado em
--    producao via MP_PIX_ENABLED=true. A env do servidor e a fonte unica
--    do liga/desliga (fail-closed em lib/mercado-pago.ts); a coluna e
--    espelho e fica alinhada em true. Desligar o Pix = MP_PIX_ENABLED=false
--    na Vercel + atualizar este espelho.
begin;

alter table public.delivery_areas enable row level security;

drop policy if exists "delivery_areas_public_read_active" on public.delivery_areas;
create policy "delivery_areas_public_read_active"
  on public.delivery_areas for select
  to anon, authenticated
  using (active = true);

drop policy if exists "Admins manage delivery areas" on public.delivery_areas;
create policy "Admins manage delivery areas"
  on public.delivery_areas for all
  to authenticated
  using (exists (select 1 from public.user_profiles
                 where user_profiles.id = auth.uid()
                   and user_profiles.role::text = 'admin'))
  with check (exists (select 1 from public.user_profiles
                 where user_profiles.id = auth.uid()
                   and user_profiles.role::text = 'admin'));

update public.store_payment_settings
   set pix_enabled = true, updated_at = now()
 where id = 1 and pix_enabled is distinct from true;

commit;
