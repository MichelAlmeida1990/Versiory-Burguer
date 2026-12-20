# Alinhamento de schema — SCHEMA_ALIGN_V2

## O que aconteceu

Em 2026-12-19 o teste de fluxo provou em produção: checkout em Dinheiro
falhava com "Erro ao criar pedido — aplique supabase/PIX_CANAL_MESAS_V1.sql"
e nenhum pedido era criado. Log do Postgres: `column
orders.checkout_idempotency_key does not exist`.

A primeira versão desta migration foi escrita contra um diagnóstico
errado do banco (schema de outra geração: `orders.address`,
`discount_amount`, `channel`, cupons com `is_active` etc.) e a
aplicação autorizada **falhou na linha 128** (`column "address" does
not exist`), com rollback total — nada aplicado, 20 pedidos intactos.

O schema real foi então extraído de `information_schema` e está
versionado em `__tests__/fixtures/real-schema-2026-12-19.json`. O teste
`__tests__/schema-align.test.ts` parseia a migration e falha se ela
referenciar tabela/coluna fora desse schema + o que ela própria cria.

## Schema real × código

Quase tudo já bate: `orders` tem `user_id, delivery_address,
customer_email, discount, access_token, repurchase_coupon_code,
payment_channel, pix_status/pix_provider/pix_payment_id/
pix_qr_code(_base64)/pix_ticket_url/pix_expires_at/pix_paid_at/
pix_amount, table_session_id, order_origin, service_fee`; e
`tables/coupons/products/order_items/order_item_options/customers/
store_payment_settings` (com `pix_enabled` etc.)/
`store_promotion_settings/order_reviews/order_status_history` já têm os
nomes do código.

Falta só:

| Área | Falta no banco |
|---|---|
| `orders` | `source_channel, external_order_id, payment_status, payment_expires_at, paid_at, closed_at, closed_by, inventory_restored_at, checkout_idempotency_key, last_payment_reconcile_at` |
| `coupon_redemptions` | `restored_at` (tem `coupon_id, phone, order_id`) |
| Tabelas | `payments, product_channel_prices, admin_operations` |
| RPCs | nenhuma do código existe: `create_order_transaction(jsonb,jsonb,jsonb), expire_pix_order, mark_pix_order_paid, open/add/close_table_transaction` |

`table_sessions` tem `opened_by, bill_requested_at, notes` (sem
`discount/include_service_fee`) e `table_session_items` tem
`created_by` — o código não usa essas tabelas direto, então nada a
fazer nelas.

## Correção

`supabase/SCHEMA_ALIGN_V2.sql` — mínima, aditiva e idempotente, sem
DROP de tabela/coluna, mantendo os 20 pedidos e o cardápio:

1. Adiciona as 10 colunas de `orders` + `coupon_redemptions.restored_at`,
   com backfill só de colunas reais (`payment_status←pix_status`,
   `payment_expires_at←pix_expires_at`, `paid_at←pix_paid_at`,
   `source_channel←order_origin`).
2. Cria `payments`, `product_channel_prices` e `admin_operations` com
   RLS (escrita só service-role/admin; preço de marketplace sem leitura
   pública).
3. Cria as 6 RPCs gravando também o espelho real
   (`order_origin/payment_channel/pix_status/pix_expires_at/
   pix_paid_at/pix_amount`), para relatórios antigos lerem o mesmo
   pedido.
4. Protege premissas que o JSON de colunas não mostra, via DO blocks:
   `orders.user_id` aceita NULL (a RPC insere NULL; tipo desconhecido),
   `orders.access_token` ganha default `gen_random_uuid()` se não tiver
   (uuid ou text), e a constraint de `delivery_type`, se existir, passa
   a aceitar `'table'` (só se nenhum pedido estiver fora do conjunto).
5. Não liga Pix (a chave continua `MP_PIX_ENABLED` na Vercel;
   `store_payment_settings.pix_enabled` não é tocado).

Código nesta branch: mensagem genérica de migration removida de todas
as rotas (detalhe vai para o log do servidor via `lib/db-error.ts`) e
erro do checkout vira alerta persistente na tela, não só toast — era o
"Pix desligado sem mensagem visível".

## Ordem segura de aplicação

1. **Migration primeiro**: colar `supabase/SCHEMA_ALIGN_V2.sql` inteiro
   no SQL Editor do Supabase `hibtybvsryravqmqozne` e rodar uma vez. A
   última consulta de verificação deve retornar `has_checkout_key`,
   `has_payment_status`, `has_create_order_rpc` e `has_payments` como
   `true`, e `orders_total` igual ao de antes (20 na data da extração).
2. **Depois o deploy** (merge desta PR com aprovação). O código atual
   em produção já passa a funcionar com a migration aplicada; o deploy
   novo só troca mensagens de erro e o alerta do checkout.
3. **Prova Dinheiro**: conta de teste, retirada, 1× Smash Burger Duplo
   (R$ 34,90) + 1× Água Mineral 300 ml (R$ 4,90) = **R$ 39,80**,
   Dinheiro, confirmar uma vez → pedido criado, ID/status na tela de
   acompanhamento, item/opção/estoque conferidos, pedido visível no
   admin/cozinha. Decidir com o Michel manter ou cancelar o demo.
4. **Prova Pix fail-closed**: com `MP_PIX_ENABLED=false`, selecionar
   Pix e confirmar → alerta persistente na tela, nenhum pedido criado,
   sacola intacta.
5. Só depois avaliar ligar Pix (teste real com o Michel pagando).

## Riscos / ressalvas

- Tipos/NOT NULL reais não constam da extração (só nomes de coluna).
  As premissas conhecidas estão protegidas por DO blocks (acima);
  restam as usuais: ids `uuid`, `status/total/delivery_fee` com
  defaults ou aceitando os valores inseridos, e checks existentes de
  `status/payment_method/pix_status` aceitando os valores do código
  (`pending/delivered/cancelled`, `cash/card/pix`,
  `pending/paid/expired/cancelled`). Se algum check divergir, a
  transação falha inteira sem aplicar nada (rollback), como na
  primeira tentativa.
- Backfill de `payment_status`: pedido antigo em Pix sem `pix_status`
  vira `pending`; conferir os 20 pedidos antigos após aplicar.
- RLS das tabelas existentes não é tocada; só as 3 tabelas novas nascem
  fechadas.
- SQL provado localmente por teste de contrato contra o schema real +
  gate (testes/build); **não** executado contra Postgres real nesta
  branch — a prova final é a aplicação autorizada + fluxo Dinheiro.
