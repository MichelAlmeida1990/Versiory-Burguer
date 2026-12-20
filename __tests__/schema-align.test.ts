import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Contrato código x banco REAL: schema atual extraído via Management API em
// 2026-12-20 (fixtures/current-schema-2026-12-20.json). A SCHEMA_ALIGN_V2 nunca persistiu (rollback + substituição pelo
// agente de navegador por outro desenho); a V3 reconcilia o schema atual.
// Este teste parseia a migration e falha se ela referenciar tabela/coluna
// que não existe no banco real nem é criada pela própria migration.
const root = process.cwd();
const sqlRaw = readFileSync(join(root, "supabase/SCHEMA_ALIGN_V3.sql"), "utf8");
const real: Record<string, string[]> = JSON.parse(
  readFileSync(join(root, "__tests__/fixtures/current-schema-2026-12-20.json"), "utf8")
);
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Sem comentários e sem literais de string (nomes dentro de '...' não são
// referências a coluna).
const sql = sqlRaw
  .replace(/--.*$/gm, "")
  .replace(/'(?:[^']|'')*'/g, "''");

// Allowlist = schema real + o que a própria migration cria.
const allowed = new Map<string, Set<string>>(
  Object.entries(real).map(([t, cols]) => [t, new Set(cols)])
);
for (const m of sql.matchAll(
  /ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+)/g
)) {
  if (!allowed.has(m[1])) allowed.set(m[1], new Set());
  allowed.get(m[1])!.add(m[2]);
}
for (const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g)) {
  const cols = new Set<string>();
  for (const line of m[2].split("\n")) {
    const col = line.trim().match(/^(\w+)\s+(UUID|TEXT|INTEGER|DECIMAL|BOOLEAN|TIMESTAMPTZ|JSONB)\b/);
    if (col) cols.add(col[1]);
  }
  allowed.set(m[1], cols);
}

describe("SCHEMA_ALIGN_V3 contra o schema atual", () => {
  it("é aditiva: nenhum DROP TABLE/COLUMN", () => {
    expect(sql).not.toMatch(/DROP\s+TABLE/i);
    expect(sql).not.toMatch(/DROP\s+COLUMN/i);
  });

  it("não referencia colunas do diagnóstico errado", () => {
    for (const banned of [
      "address", "discount_amount", "usage_count", "is_active",
      "valid_from", "valid_until", "min_order_value",
      "max_uses_per_customer", "option_name", "option_value",
      "is_featured", "mp_order_id", "qr_code_copy_paste",
      "create_order_atomic",
    ]) {
      expect(sql, `coluna inexistente referenciada: ${banned}`)
        .not.toMatch(new RegExp(`\\b${banned}\\b`));
    }
    // channel só existe na tabela nova product_channel_prices.
    expect(sql).not.toMatch(/\borders\.channel\b/);
  });

  it("toda tabela referenciada existe (real ou criada)", () => {
    const refs = new Set<string>();
    for (const m of sql.matchAll(
      /\b(?:FROM|JOIN|INTO|UPDATE|TABLE|ON)\s+(?:public\.)?(\w+)/g
    )) {
      refs.add(m[1].toLowerCase());
    }
    const ignore = new Set([
      "information_schema", "pg_proc", "pg_namespace", "pg_constraint",
      "jsonb_array_elements", "jsonb_to_recordset", "conflict", "delete", "if", "function", "on",
    ]);
    for (const t of refs) {
      if (ignore.has(t) || /^[vp]_/.test(t) || t.length === 1 || t === "public") continue;
      expect(allowed.has(t), `tabela inexistente: ${t}`).toBe(true);
    }
  });

  it("colunas de INSERT/UPDATE/ADD COLUMN existem na tabela", () => {
    for (const m of sql.matchAll(/INSERT INTO (\w+)\s*\(([^)]*)\)/g)) {
      for (const col of m[2].split(",").map((c) => c.trim()).filter(Boolean)) {
        expect(allowed.get(m[1])?.has(col), `${m[1]}.${col}`).toBe(true);
      }
    }
    for (const m of sql.matchAll(/UPDATE (\w+)\s+SET ([\s\S]*?)(?:\bWHERE\b|;)/g)) {
      for (const assign of m[2].split(/,(?![^()]*\))/) ) {
        const col = assign.trim().match(/^(\w+)\s*=/);
        if (col) {
          expect(allowed.get(m[1])?.has(col[1]), `${m[1]}.${col[1]}`).toBe(true);
        }
      }
    }
  });

  it("campos de %ROWTYPE existem na tabela", () => {
    const rowtypes: Record<string, string> = {
      v_order: "orders", v_existing: "orders", v_coupon: "coupons",
      v_product: "products", v_table: "tables",
    };
    for (const [varName, table] of Object.entries(rowtypes)) {
      for (const m of sql.matchAll(new RegExp(`\\b${varName}\\.(\\w+)`, "g"))) {
        expect(allowed.get(table)?.has(m[1]), `${table}.${m[1]}`).toBe(true);
      }
    }
  });

  it("cria só o que falta: colunas, tabelas e RPCs", () => {
    for (const col of [
      "checkout_idempotency_key", "payment_expires_at", "paid_at",
      "closed_at", "closed_by", "inventory_restored_at",
      "last_payment_reconcile_at",
    ]) {
      expect(sql).toContain(`orders ADD COLUMN IF NOT EXISTS ${col}`);
      expect(real.orders).not.toContain(col);
    }
    // Já existem no desenho atual: não recriar.
    for (const col of ["payment_status", "source_channel", "external_order_id",
                       "checkout_key", "subtotal", "user_id", "access_token"]) {
      expect(real.orders).toContain(col);
      expect(sql).not.toContain(`orders ADD COLUMN IF NOT EXISTS ${col}`);
    }
    expect(sql).toContain("coupon_redemptions ADD COLUMN IF NOT EXISTS restored_at");
    expect(sql).toContain("product_channel_prices ADD COLUMN IF NOT EXISTS available");
    for (const col of ["attempt", "amount_cents", "currency", "external_id",
                       "external_reference", "provider_status", "audit"]) {
      expect(sql).toContain(`payments ADD COLUMN IF NOT EXISTS ${col}`);
      expect(real.payments).not.toContain(col);
    }
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS admin_operations");
    expect(real.admin_operations).toBeUndefined();
    for (const fn of ["create_order_transaction", "expire_pix_order",
                      "mark_pix_order_paid", "open_table_transaction",
                      "add_table_item_transaction", "close_table_transaction"]) {
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION ${fn}`);
    }
    // payments/product_channel_prices já existem: alinhar, não recriar.
    expect(sql).not.toMatch(/CREATE TABLE IF NOT EXISTS (orders|coupons|tables|products|payments|product_channel_prices|store_promotion_settings|order_reviews|order_status_history)\b/);
  });

  it("backfill e espelho usam só colunas reais", () => {
    for (const pair of ["pix_status", "pix_expires_at", "pix_paid_at",
                        "order_origin", "payment_channel", "pix_amount",
                        "checkout_key", "subtotal"]) {
      expect(real.orders).toContain(pair);
      expect(sql).toContain(pair);
    }
  });

  it("não liga Pix", () => {
    expect(sql).not.toMatch(/pix_enabled\s*=\s*true/i);
    expect(sql).not.toMatch(/MP_PIX_ENABLED\s*=\s*true/i);
  });
});

describe("mensagens de erro ao cliente", () => {
  it("nenhuma rota manda o cliente aplicar migration", () => {
    for (const file of [
      "app/api/orders/route.ts",
      "app/api/admin/tables/[id]/open/route.ts",
      "app/api/admin/tables/[id]/close/route.ts",
      "app/api/admin/orders/[id]/items/route.ts",
      "app/api/admin/coupons/route.ts",
      "app/api/admin/settings/route.ts",
      "components/admin/promotions-panel.tsx",
    ]) {
      expect(read(file)).not.toMatch(/aplique supabase/i);
    }
  });

  it("erro de banco vai detalhado para o log do servidor", () => {
    expect(read("lib/db-error.ts")).toContain("console.error");
    expect(read("app/api/orders/route.ts")).toContain(
      'logDbError("create_order_transaction"'
    );
  });

  it("checkout mostra erro persistente inline, não só toast", () => {
    const checkout = read("app/checkout/page.tsx");
    expect(checkout).toContain("checkoutError");
    expect(checkout).toContain('role="alert"');
    expect(checkout).toContain("setCheckoutError(null)");
  });
});
