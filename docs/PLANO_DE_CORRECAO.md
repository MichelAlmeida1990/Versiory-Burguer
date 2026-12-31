# Plano de correção — Versiory Eats (antes Versiory-Burguer)

> Análise feita em 04/12/2026 sobre o repositório `MichelAlmeida1990/Versiory-Burguer`.
> Último commit analisado: `99e3a5f` — 10/02/2026 ("Ultimas correções de produção").
> Stack verificada: Next.js 14.2.3 (o README diz 15 — corrigir), React 18, TypeScript, Tailwind, Zustand, Supabase, Vercel (gru1).

## Veredito

Sistema de pedidos para restaurante bem mais completo que um cardápio simples, mas **não é uma loja pronta para produção**: pagamento é só seleção de método, preço/total vêm do cliente, pedidos são legíveis/alteráveis por qualquer pessoa com a anon key, e há uma credencial commitada no repo.

## Prioridade 1 — Crítico (fazer antes de qualquer venda real)

- [ ] **Travar o acesso a pedidos no Supabase (RLS)**
  - Hoje, no `supabase/COMPLETO.sql`, as políticas permitem `SELECT true` e `UPDATE true` em `orders`.
  - Aplicar o `supabase/SECURITY_HARDENING.sql` no banco real e confirmar no painel do Supabase qual script está de fato aplicado — há vários SQLs conflitantes no repo.
  - Regra alvo: cliente só lê os próprios pedidos; atualização de status só para admin autenticado.
- [ ] **Autenticar `PATCH /api/orders/[id]/status` e `GET /api/orders`**
  - Arquivos: `app/api/orders/[id]/status/route.ts`, `app/api/orders/route.ts`.
  - Hoje não há autenticação nem validação do status. Usar o mesmo padrão das APIs de admin (`Authorization: Bearer` + `user_profiles.role === 'admin'`, ver `app/api/admin/products/route.ts` e `docs/ADMIN_API.md`).
  - Validar o status contra a lista permitida: pending, confirmed, preparing, ready, delivering, delivered, cancelled.
- [ ] **Remover a credencial commitada e trocar a chave**
  - Arquivo: `scripts/inspect_orders.js` (contém URL do projeto Supabase e chave publishable em texto claro). Verificar também `scripts - Copia/` e o histórico do git.
  - Apagar o valor do arquivo, mover o script para fora do repo ou para variáveis de ambiente, trocar a anon key no Supabase e rodar uma varredura de segredos no histórico.
  - Não commitar service-role key em hipótese alguma.
- [ ] **Remover rotas de debug e logs com dados pessoais**
  - Rotas: `app/api/debug/*`, `app/api/test/*`, `status-debug`, `status-simple`, `status-verbose`.
  - Remover `console.log` do corpo do pedido em `app/api/orders/route.ts` (nome, telefone, e-mail, endereço).

## Prioridade 2 — Alto (corrigir o fluxo de venda)

- [ ] **Recalcular preço e total no servidor**
  - Arquivo: `app/api/orders/route.ts`.
  - Hoje grava `item.price` e `total` enviados pelo cliente. Buscar preço e `price_modifier` das opções no banco, recalcular subtotal + frete + desconto e persistir `selectedOptions` em `order_item_options` (a tabela existe, mas nada a preenche).
  - Validar quantidade (não aceitar negativa/zero) e conferir que os produtos pertencem ao `restaurant_id` informado.
- [ ] **Corrigir o cupom**
  - Arquivo: `app/carrinho/page.tsx` — cupom fixo `DEMO10` (10% off) só existe no carrinho; o checkout recalcula sem cupom e o desconto some.
  - Ou remover o `DEMO10`, ou propagar o desconto ao checkout e ao pedido, com validação no servidor. Não existe tabela de cupons no SQL.
- [ ] **Corrigir o frete**
  - Arquivos: `app/checkout/page.tsx`, `app/carrinho/page.tsx` — taxa fixa de R$ 5,00 (`deliveryFee = useState(5.0)`).
  - Criar `delivery_settings` (bairro → taxa/tempo) e usar no checkout. Hoje a tabela só é citada no `SECURITY_HARDENING.sql`.
- [ ] **Estoque atômico**
  - Arquivo: `app/api/orders/route.ts` — baixa de estoque é leitura + update, sem transação e sem checar saldo.
  - Usar função RPC transacional (`UPDATE … WHERE stock_quantity >= quantity`), recusando a venda sem saldo.

## Prioridade 3 — Médio (virar loja de verdade)

- [ ] **Pagamento real**
  - Hoje não há gateway, QR Code PIX, webhook nem tabela `payments`. O doc `INTEGRACAO_GATEWAY_PAGAMENTO.md` já desenha o fluxo (sugere Mercado Pago para começar).
  - Criar cobrança, QR Code PIX, webhook de confirmação e tabela `payments`. Pedido só vira "pago" após confirmação do webhook.
- [ ] **Tempo real de verdade na cozinha**
  - Arquivo: `app/cozinha/page.tsx` — hoje faz polling a cada 3 segundos. Trocar por canal Realtime do Supabase (como já existe em `app/pedidos/page.tsx`) e garantir que `orders` está na publicação Realtime.
- [ ] **Corrigir o README**
  - Next.js 15 → 14.2.3 (ou atualizar o projeto para 15), "taxa por bairro" → taxa fixa, "cupons" → só DEMO10 no carrinho, "pagamento" → simulado, "carrinho sincronizado" → só localStorage.
- [ ] **Limpeza do repo**
  - Apagar pastas ` - Copia` (`.history - Copia`, `node_modules - Copia`, `.next - Copia`, `contexts - Copia`, `docs - Copia`, `scripts - Copia`, `store - Copia`, `__tests__ - Copia`), `_backups/`, `app/globals.css.backup` e os ~25 arquivos `.md` de análise soltos na raiz (mover o útil para `docs/`).
  - Consolidar os SQLs em um único script versionado e decidir: single-tenant oficial ou multi-tenant — hoje o cardápio público (`app/cardapio/page.tsx`) não filtra por restaurante.

## Prioridade 4 — Estrutural

- [ ] Unificar o cliente Supabase (remover `@supabase/auth-helpers-nextjs` legado, ficar só com `@supabase/ssr`), papéis claros em `user_profiles.role` e `AuthGuard` checando cargo.
- [ ] Autenticação de cliente (WhatsApp OTP / Google) para substituir a identificação por e-mail em `localStorage` em `app/pedidos/page.tsx`.
- [ ] Testes do fluxo crítico: criação de pedido (preço/total recalculado, opções persistidas, estoque), mudança de status com/sem auth e RLS. Hoje só há teste de rejeição 401 das APIs de admin.
- [ ] Comunicação: e-mail / WhatsApp de confirmação do pedido (hoje só toast + página de acompanhamento).
- [ ] Auditoria de dependências (`npm audit`), revisão da CSP permissiva em `next.config.js` (`unsafe-inline`, `unsafe-eval`, `dangerouslyAllowSVG: true`).

## O que NÃO dá para corrigir só no repo

- Aplicar o RLS correto e confirmar qual SQL está no banco de produção: precisa do painel do Supabase.
- Trocar a anon key: precisa do painel do Supabase.
- Pagamento real: precisa de conta e credenciais do gateway (Mercado Pago / Asaas / Stripe).
- Deploy: confirmar o estado real na Vercel (só a config `vercel.json` foi verificada).
