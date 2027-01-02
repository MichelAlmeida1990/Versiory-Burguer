# Scripts SQL

## Aplicar agora

`SECURITY_FIX_20270101.sql`, no SQL Editor do Supabase.

1. Rode primeiro só a consulta de conferência do topo e salve o resultado (o editor mostra apenas o último resultado).
2. Rode o script inteiro e compare com a consulta do final.
3. Teste: cardápio sem login, um pedido, e no painel: desativar produto, ver pedidos e mesas.

## Não rodar de novo

Estes scripts antigos recriam políticas abertas e reabrem brechas:

- `COMPLETO.sql`
- `RESET_COMPLETO.sql`
- `SECURITY_HARDENING.sql` (o nome engana: libera escrita em pedidos e perfis a qualquer conta logada)
- `FIX_MISSING_TABLES.sql`
- `FIX_ORDERS_SCHEMA.sql`
- `CREATE_TABLES_MODULE.sql`

Os exemplos de SQL nos `.md` da raiz também não devem ser aplicados. Se algum script antigo for rodado por engano, rode `SECURITY_FIX_20270101.sql` novamente.
