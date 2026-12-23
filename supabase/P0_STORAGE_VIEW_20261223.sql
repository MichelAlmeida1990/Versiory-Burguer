-- Versiory Eats — Lote A P0 auditoria 2026-12-23 (idempotente)
-- 1) Bucket images: era publico sem limite de tamanho/tipo e com
--    INSERT/DELETE para anon (apagar fotos do cardapio, subir arquivo
--    arbitrario/SVG). Upload/delete no codigo so existe nas telas admin
--    (produtos/categorias, sessao autenticada). Leitura publica fica
--    (vitrine); escrita so admin (user_profiles.role='admin', mesmo
--    padrao de delivery_areas/categories). Limites: 5 MB e so imagem
--    raster (sem SVG = sem XSS armazenado). Objetos atuais: 43,
--    jpeg/png, max ~1,1 MB — nenhum quebra.
-- 2) View customer_with_default_address: sem security_invoker, owner
--    postgres (bypassrls) e SELECT/INSERT/UPDATE/DELETE/TRUNCATE para
--    anon/authenticated — vazava nome/email/telefone/endereco+lat/long
--    de todos os clientes sem login. Nenhum uso no codigo. Passa a
--    security_invoker (respeita RLS de customers/customer_addresses)
--    e sem grant para anon/authenticated/public.
begin;

update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif']
 where id = 'images';

drop policy if exists "Permitir upload de imagens" on storage.objects;
drop policy if exists "Permitir leitura de imagens" on storage.objects;
drop policy if exists "Permitir exclusão de imagens" on storage.objects;
drop policy if exists "images_public_read" on storage.objects;
drop policy if exists "images_admin_write" on storage.objects;

create policy "images_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'images');

create policy "images_admin_write"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'images'
         and exists (select 1 from public.user_profiles
                      where user_profiles.id = auth.uid()
                        and user_profiles.role::text = 'admin'))
  with check (bucket_id = 'images'
         and exists (select 1 from public.user_profiles
                      where user_profiles.id = auth.uid()
                        and user_profiles.role::text = 'admin'));

alter view public.customer_with_default_address
  set (security_invoker = true);

revoke all on public.customer_with_default_address
  from public, anon, authenticated;

commit;
