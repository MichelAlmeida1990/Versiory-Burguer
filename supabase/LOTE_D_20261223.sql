-- Lote D auditoria 2026-12-23: log proprio de incidentes/implantacoes.
-- Aditivo e idempotente. Sem acesso anon/authenticated: so service_role
-- (API admin) le e escreve. RLS ligada sem policy publica = negado.
create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('incidente','implantacao','ajuste','correcao')),
  status text not null default 'open' check (status in ('open','fixed','ignored')),
  source text not null default 'manual',
  message text not null,
  cause text,
  fix text,
  pr text,
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists incidents_created_at_idx on public.incidents (created_at desc);
create index if not exists incidents_status_idx on public.incidents (status);
alter table public.incidents enable row level security;
revoke all on table public.incidents from public, anon, authenticated;
grant all on table public.incidents to service_role;

insert into public.incidents (type, status, source, message, fix, pr)
select 'correcao','fixed','auditoria-2026-12-23',
       'Lote A P0: storage images aberto e view de clientes vazando PII',
       'Storage so admin com limite 5MB/mime; view security_invoker e revoke anon',
       '#27'
where not exists (select 1 from public.incidents where pr = '#27' and source = 'auditoria-2026-12-23');
insert into public.incidents (type, status, source, message, fix, pr)
select 'correcao','fixed','auditoria-2026-12-23',
       'Lote B P1 banco: funcoes legadas e leituras/INSERTs publicos',
       'Legadas dropadas/revogadas, RLS fechada, reataque ok',
       '#28'
where not exists (select 1 from public.incidents where pr = '#28' and source = 'auditoria-2026-12-23');
insert into public.incidents (type, status, source, message, fix, pr)
select 'correcao','fixed','auditoria-2026-12-23',
       'Lote C P1 API: rate limit, replay, cupom, gate, status, claim Pix',
       'API endurecida, suite 100/100, reataque banco 11/11',
       '#29'
where not exists (select 1 from public.incidents where pr = '#29' and source = 'auditoria-2026-12-23');
insert into public.incidents (type, status, source, message, fix, pr)
select 'ajuste','open','auditoria-2026-12-23',
       'Lote D front/config: CSP/headers, Next 14.2.35, Leaflet npm, scheduler, backup, CI, log proprio',
       'PR lote D aberta sem merge; fechar apos merge/deploy',
       'lote-d'
where not exists (select 1 from public.incidents where pr = 'lote-d' and source = 'auditoria-2026-12-23');
