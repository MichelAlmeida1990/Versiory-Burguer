import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("P1 lote B banco 2026-12-23", () => {
  const sql = read("supabase/P1_LOTE_B_20261223.sql");

  it("dropa funcoes legadas anon sem uso no codigo", () => {
    for (const fn of [
      "mark_order_payment",
      "expire_stale_orders",
      "audit_customer_action",
      "create_order_rpc",
      "associar_produtos_antigos_a_usuario",
      "open_table_session",
      "recalc_table_session",
      "close_table_session",
      "validate_coupon",
      "register_customer",
    ]) {
      expect(sql).toContain(`drop function if exists public.${fn}`);
    }
    expect(sql).toContain(
      "revoke execute on all functions in schema public from public, anon, authenticated"
    );
  });

  it("fecha SELECT publico e recorta settings por coluna", () => {
    expect(sql).toContain('drop policy if exists "store_payment_settings_select_public"');
    expect(sql).toContain('drop policy if exists "coupon_redemptions_public_read"');
    expect(sql).toContain('drop policy if exists "coupons_public_read_active"');
    expect(sql).toContain('drop policy if exists "product_channel_prices_public_read"');
    expect(sql).toContain(
      "grant select (id, free_shipping_min, whatsapp_number, eta_min_minutes, eta_max_minutes)"
    );
  });

  it("remove INSERT true e protege customers por coluna", () => {
    expect(sql).toContain('drop policy if exists "Anyone can create customers"');
    expect(sql).toContain('drop policy if exists "Anyone can create delivery zones"');
    expect(sql).toContain('drop policy if exists "Anyone can create order status history"');
    expect(sql).toContain('drop policy if exists "Anyone can insert item options"');
    expect(sql).toContain('drop policy if exists "Authenticated users can create categories"');
    expect(sql).not.toMatch(/grant (select|insert|update) \([^)]*password_hash/);
    expect(sql).not.toMatch(/grant (select|insert|update) \([^)]*total_spent/);
  });

  it("UPDATE own com with_check, role operator e discount_type canonico", () => {
    expect(sql).toContain("with check (customer_id = auth.uid())");
    expect(sql).toContain("with check (auth.uid() = user_id)");
    expect(sql).toContain("array['admin','operator','kitchen','customer']");
    expect(sql).toContain("discount_type = any (array['percent','fixed'])");
    expect(sql).toContain("discount_value <= 100");
  });

  it("default ACL nao nasce aberto e anon nao escreve/trunca", () => {
    expect(sql).toContain("alter default privileges for role postgres in schema public");
    expect(sql).toContain("revoke all on tables from public, anon, authenticated");
    expect(sql).toContain("revoke truncate, trigger, references");
  });
});
