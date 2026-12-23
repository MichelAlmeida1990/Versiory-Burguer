# GitHub workflows (templates)

O GitHub App usado pelo agente não tem permissão `workflows`, então estes arquivos ficam como templates. Para ativar, copie cada `.yml` para `.github/workflows/` (pelo GitHub web ou concedendo a permissão ao App) e crie os secrets indicados.

- `ci.yml` — testes + typecheck + build em push/PR. Sem secrets.
- `expire-orders.yml` — scheduler de expiração a cada 10 min chamando `POST /api/payments/expire`. Secret: `EATS_CRON_SECRET` (mesmo valor do `CRON_SECRET` da Vercel).
- `backup.yml` — backup semanal do Postgres via `pg_dump`, artefato retido 30 dias. Secret: `SUPABASE_DB_URL` (connection string do Supabase, modo session).
