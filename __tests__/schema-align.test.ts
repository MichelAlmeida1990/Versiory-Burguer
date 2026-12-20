import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Contrato código x banco: a migration SCHEMA_ALIGN_V2 precisa criar
// tudo que o código em produção lê/escreve, sem apagar nada do schema
// real. Se alguém adicionar coluna/RPC nova no código sem migration,
// este teste quebra antes do deploy (foi assim que o checkout Dinheiro
// quebrou em produção em 2026-12-19).
const root = process.cwd();
const sql = readFileSync(join(root, "supabase/SCHEMA_ALIGN_V2.sql"), "utf8");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("SCHEMA_ALIGN_V2", () => {
  it("é aditiva: nenhum DROP TABLE/COLUMN", () => {
    const body = sql.replace(/--.*$/gm, "");
    expect(body).not.toMatch(/DROP\s+TABLE/i);
    expect(body).not.toMatch(/DROP\s+COLUMN/i);
  });

  it("cria as colunas de orders que o código exige", () => {
    for (const col of [
      "user_id", "customer_email", "delivery_address", "discount",
      "source_channel", "payment_status", "payment_expires_at",
      "checkout_idempotency_key", "access_token", "inventory_restored_at",
      "repurchase_coupon_code", "last_payment_reconcile_at",
    ]) {
      expect(sql).toContain(`ADD COLUMN IF NOT EXISTS ${col}`);
    }
  });

  it("espelha colunas reais nas RPCs (address/discount_amount/channel/pix_status)", () => {
    for (const col of ["address", "discount_amount", "channel", "pix_status",
                       "option_name", "option_value", "product_name", "notes"]) {
      expect(sql).toContain(col);
    }
  });

  it("cria tabelas e RPCs do contrato", () => {
    for (const table of ["product_channel_prices", "payments",
                         "admin_operations", "store_promotion_settings",
                         "order_reviews", "order_status_history"]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    for (const fn of ["create_order_transaction", "expire_pix_order",
                      "mark_pix_order_paid", "open_table_transaction",
                      "add_table_item_transaction", "close_table_transaction"]) {
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION ${fn}`);
    }
    expect(sql).toContain("p_order JSONB");
    expect(sql).toContain("tables ADD COLUMN IF NOT EXISTS current_order_id");
    expect(sql).toContain("coupons ADD COLUMN IF NOT EXISTS bound_phone");
    expect(sql).toContain("coupon_redemptions ADD COLUMN IF NOT EXISTS phone");
    expect(sql).toContain("order_item_options ADD COLUMN IF NOT EXISTS option_value_id");
    expect(sql).toContain("products ADD COLUMN IF NOT EXISTS featured");
  });

  it("não liga Pix nem inventa dado de loja", () => {
    expect(sql).not.toMatch(/MP_PIX_ENABLED\s*=\s*true/i);
    expect(sql).toContain("pix_enabled BOOLEAN DEFAULT false");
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
