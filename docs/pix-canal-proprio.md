# Pix no canal próprio — Versiory Eats

Decisão: independente no centro, conectado nas bordas. O canal próprio
é o principal; iFood, 99Food e Keeta serão módulos opcionais futuros,
com adaptador próprio e homologação. Nenhum marketplace é necessário
para vender, receber Pix ou operar a cozinha.

## Ordem segura de ativação

1. Aplicar `supabase/SCHEMA_ALIGN_V2.sql` no SQL Editor do Supabase
   (ver `docs/schema-align-v2.md`). NÃO aplicar
   `PIX_CANAL_MESAS_V1.sql`/`CONVERSAO_V1.sql`/`RETENCAO_V1.sql`: foram
   escritas contra schema assumido e falham no banco real; a V2
   substitui as três de forma aditiva.
2. Conferir pedidos antigos: origem `own`/`table`, sem marketplace
   retroativo e sem pagamento antigo marcado como pago.
3. Criar/usar a aplicação Mercado Pago da loja e cadastrar o webhook:
   `https://SEU-DOMINIO/api/webhooks/mercadopago`
4. Configurar somente no servidor (Vercel Production):
   - `MP_PIX_ENABLED=false` inicialmente
   - `MP_ACCESS_TOKEN`
   - `MP_WEBHOOK_SECRET`
   - `MP_ENV=production` (ou `test` com token `TEST-`)
   - `CRON_SECRET`
5. Fazer deploy com Pix desligado e smoke do cardápio/checkout sem Pix.
6. Ligar `MP_PIX_ENABLED=true`, fazer compra Pix real de R$ 1,00 com o
   responsável, confirmar QR, webhook/reconciliação, cozinha só após
   pago e estorno.
7. Expiração: `vercel.json` agenda GET diário autenticado por
   `CRON_SECRET` (limite do Hobby). Para varredura a cada poucos
   minutos, agendar também `POST /api/payments/expire` autenticado
   em scheduler externo/Supabase; sem isso, estoque/cupom de Pix
   abandonado podem demorar até a varredura diária ou reconciliação
   do próprio pedido.

Sem configuração completa e coerente, o checkout Pix retorna 503
antes de baixar estoque ou queimar cupom. Ele nunca degrada
silenciosamente para pagamento na entrega.

## Regras

- Origem é atribuída pelo servidor: `own`, `table` ou `admin`.
  Marketplaces só entram pelo adaptador futuro homologado.
- Preço por canal fica em `product_channel_prices`; sem linha, vale
  `products.price`. Preço de marketplace não é leitura pública.
- Cupom, frete grátis e desconto Pix de 5% são do canal próprio.
- Pedido Pix não pago não entra na cozinha.
- Expiração em 30 minutos restaura estoque e cupom uma única vez.
- Pagamento tardio em pedido expirado/cancelado não ressuscita o
  pedido; fica registrado para estorno/conciliação.
- Mesa abre, recebe item e fecha só por API admin transacional,
  com pedido esperado e idempotência. No fechamento da mesa, `pix`
  registra pagamento manual recebido no caixa; não gera QR online.
  QR de mesa para o cliente pedir sozinho exige token assinado da mesa
  em lote futuro — `table_id` solto não é aceito do navegador.
- WhatsApp, ETA e nota só aparecem com dado real cadastrado.
