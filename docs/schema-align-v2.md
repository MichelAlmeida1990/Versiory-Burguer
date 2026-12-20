# Alinhamento de schema — SCHEMA_ALIGN_V2

## O que aconteceu

Em 2026-12-19 o teste de fluxo provou em produção: checkout em Dinheiro
falhava com “Erro ao criar pedido — aplique supabase/PIX_CANAL_MESAS_V1.sql”
e nenhum pedido era criado. Log do Postgres: `column
orders.checkout_idempotency_key does not exist`.

Causa: as migrations `PIX_CANAL_MESAS_V1`, `CONVERSAO_V1` e `RETENCAO_V1`
foram escritas contra um schema assumido, não contra o banco real
(`hibtybvsryravqmqozne`). A V1 já começa com
`ALTER TABLE orders ALTER COLUMN user_id DROP NOT NULL` — coluna que não
existe no banco real — então a transação inteira falha e nada é aplicado.

## Divergências (código × banco real)

| Área | Código espera | Banco real |
|---|---|---|
| Pedido | `user_id, customer_email, delivery_address, discount, source_channel, payment_status, payment_expires_at, checkout_idempotency_key, access_token, inventory_restored_at, repurchase_coupon_code` | `customer_id, address, discount_amount, channel, pix_status/pix_*` |
| Itens | `order_items.observations` | `notes, product_name, subtotal` |
| Opções | `option_id, option_value_id, name, value_name, price_modifier` | `option_name, option_value, price` |
| Cupons | `min_subtotal, max_uses_per_phone, starts_at, expires_at, active, bound_phone` | `min_order_value, max_uses_per_customer, valid_from, valid_until, is_active` |
| Resgates | `phone, restored_at` | `customer_id, discount_amount` |
| Mesas | `tables.current_order_id, label, qr_token, active` | `name, qr_code, is_active` + `table_sessions` |
| Pagamento loja | `pix_enabled, pix_provider, tables_enabled` | `enabled, provider, cash/card_on_delivery_enabled` |
| Produtos | `featured, tags, restaurant_id` | `is_featured` |
| Tabelas | `payments, product_channel_prices, admin_operations, store_promotion_settings, order_reviews, order_status_history` | não constam |
| RPCs | `create_order_transaction(jsonb,jsonb,jsonb)`, `expire_pix_order`, `mark_pix_order_paid`, mesas com idempotência | `create_order_transaction` de 13 args; mesas de outra assinatura |

Efeitos: nenhum fluxo de pedido fechava; acompanhamento por
`access_token` dava 404; filtro “Pix aguardando” da cozinha nunca atuava
(Pix pendente entrava na cozinha); tela de mesas quebrava no embed
`orders:current_order_id`; cupom validava sem as travas de
validade/mínimo/limite.

## Correção

`supabase/SCHEMA_ALIGN_V2.sql` — aditiva e idempotente, sem DROP de
tabela/coluna, mantendo os pedidos e o cardápio existentes:

1. Adiciona as colunas do código e faz backfill a partir das reais
   (`delivery_address←address`, `discount←discount_amount`,
   `source_channel←channel`, `payment_status←pix_status`, cupons, mesas,
   produtos, opções, itens).
2. Cria as tabelas faltantes com RLS (escrita só service-role/admin).
3. Recria as RPCs do código gravando **os dois desenhos** (espelho:
   `address` e `delivery_address`, `discount_amount` e `discount`,
   `channel` e `source_channel`, `pix_status` e `payment_status`,
   `option_name/option_value/price` e `name/value_name/price_modifier`,
   `product_name/notes/subtotal` nos itens). RPCs antigas de outra
   assinatura não são removidas.
4. Não liga Pix (`pix_enabled` nasce `false`; a chave continua
   `MP_PIX_ENABLED` na Vercel).

Código nesta branch: mensagem genérica de migration removida de todas
as rotas (detalhe vai para o log do servidor via `lib/db-error.ts`) e
erro do checkout vira alerta persistente na tela, não só toast — era o
“Pix desligado sem mensagem visível”.

## Ordem segura de aplicação

1. **Migration primeiro**: colar `supabase/SCHEMA_ALIGN_V2.sql` inteiro
   no SQL Editor do Supabase e rodar uma vez. A última consulta de
   verificação deve retornar `has_checkout_key`, `has_payment_status`,
   `has_create_order_rpc` e `has_payments` como `true`, e
   `orders_total` igual ao de antes (20 na data do diagnóstico).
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

- Policies de `tables`/`coupons`: a migration fecha policies abertas
  nomeadas e deixa gestão só para admin autenticado (desenho da PR #19).
  Se alguma tela pública lia mesas/cupons anonimamente, ela passa a
  depender de sessão admin — conferir mesas e promoções logado.
- `coupons.code` único: se houver códigos duplicados, o índice único é
  pulado sem falhar a migration (tratar duplicidade à parte).
- Backfill de `payment_status`: pedido antigo em Pix sem `pix_status`
  vira `pending`; conferir os 20 pedidos antigos após aplicar.
- SQL validado por parse (pglast) e teste de contrato no repo; **não**
  foi executado contra Postgres real nesta branch — a prova é a
  aplicação autorizada + fluxo Dinheiro acima.
