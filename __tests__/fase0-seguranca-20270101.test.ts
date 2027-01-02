import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  checkPayOnDeliveryCap,
  checkPayOnDeliveryPendingLimit,
  PAY_ON_DELIVERY_MAX_UNITS_PER_ITEM,
  PAY_ON_DELIVERY_MAX_TOTAL,
  PAY_ON_DELIVERY_MAX_PENDING_PER_PHONE,
} from "../lib/pay-on-delivery-limits";

const read = (p: string) => readFileSync(p, "utf8");

describe("teto do pagamento na entrega", () => {
  const item = (quantity: number, product_id = "a") => ({ product_id, quantity });

  it("usa 20 unidades, R$ 1.000 e 3 pendentes", () => {
    expect(PAY_ON_DELIVERY_MAX_UNITS_PER_ITEM).toBe(20);
    expect(PAY_ON_DELIVERY_MAX_TOTAL).toBe(1000);
    expect(PAY_ON_DELIVERY_MAX_PENDING_PER_PHONE).toBe(3);
  });

  it("aceita exatamente no limite", () => {
    expect(checkPayOnDeliveryCap([item(20)], 1000)).toBeNull();
  });

  it("recusa acima de 20 unidades, mesmo dividindo em linhas", () => {
    expect(checkPayOnDeliveryCap([item(21)], 100)?.status).toBe(400);
    expect(checkPayOnDeliveryCap([item(15), item(6)], 100)?.status).toBe(400);
    expect(checkPayOnDeliveryCap([item(15), item(15, "b")], 100)).toBeNull();
  });

  it("recusa total acima de R$ 1.000", () => {
    const result = checkPayOnDeliveryCap([item(1)], 1000.01);
    expect(result?.status).toBe(400);
    expect(result?.error).toContain("Pix");
  });

  it("limite por telefone decide pela contagem", () => {
    expect(checkPayOnDeliveryPendingLimit(0)).toBeNull();
    expect(checkPayOnDeliveryPendingLimit(2)).toBeNull();
    expect(checkPayOnDeliveryPendingLimit(3)?.status).toBe(429);
    expect(checkPayOnDeliveryPendingLimit(9)?.status).toBe(429);
  });
});

describe("rotas e workflow", () => {
  it("checkout aplica teto e limite só fora do Pix, antes de baixar estoque", () => {
    const s = read("app/api/orders/route.ts");
    const create = s.indexOf('"create_order_transaction"');
    expect(s.indexOf("checkPayOnDeliveryCap(")).toBeGreaterThan(0);
    expect(s.indexOf("checkPayOnDeliveryCap(")).toBeLessThan(create);
    expect(s.indexOf("checkPayOnDeliveryPendingLimit(")).toBeLessThan(create);
  });

  it("rota Pix não devolve error.message", () => {
    const s = read("app/api/orders/[id]/pix/route.ts");
    expect(s).not.toContain("error?.message");
    expect(s).toContain("Não foi possível gerar o Pix agora. Tente novamente.");
    expect(s).toContain("console.error(");
  });

  it("expiração não cancela comanda de mesa aberta", () => {
    expect(read("app/api/payments/expire/route.ts")).toContain('.is("table_id", null)');
  });

  it("sem senha de demonstração no código", () => {
    expect(read("lib/customer-auth.ts")).not.toContain("demo123");
  });

  it("workflow chama a expiração a cada 15 min com o segredo", () => {
    const s = read(".github/workflows/expire-orders.yml");
    expect(s).toContain("*/15 * * * *");
    expect(s).toContain("workflow_dispatch");
    expect(s).toContain("secrets.CRON_SECRET");
    expect(s).toContain("Authorization: Bearer");
  });

  it("SQL fecha as políticas abertas sem apagar dados", () => {
    const s = read("supabase/SECURITY_FIX_20270101.sql");
    for (const name of [
      "Admins can manage product options",
      "Admins can manage option values",
      "Authenticated users can update orders",
      "Authenticated users can delete orders",
      "Anyone can create products",
      "Anyone can view selection",
      "Authenticated users can manage profiles",
    ]) expect(s).toContain(`DROP POLICY IF EXISTS "${name}"`);
    expect(s).not.toMatch(/^\s*(DELETE FROM|TRUNCATE|DROP TABLE)/im);
    expect(s).not.toMatch(/REVOKE[^;]*ON (TABLE )?public\.products FROM[^;]*authenticated/i);
  });
});

describe("ajustes da revisão", () => {
  it("SQL derruba política 'qualquer logado', liga RLS e cria leitura do cardápio", () => {
    const s = read("supabase/SECURITY_FIX_20270101.sql");
    expect(s).toContain("auth.uidisnotnull");
    expect(s).toContain("auth.role=''authenticated''");
    expect(s).toContain("'delivery_settings'");
    expect(s).toContain("enable row level security', t");
    expect(s).toContain("cmd='SELECT' and qual='true'");
  });

  it("SQL derruba leitura aberta de clientes, cupons, configurações e registros", () => {
    const s = read("supabase/SECURITY_FIX_20270101.sql");
    const bloco = s.slice(s.indexOf("-- leitura aberta cai em tudo"), s.indexOf("loop\n    execute format('drop policy"));
    for (const t of [
      "customer_audit", "customer_sessions", "customer_preferences", "customer_favorites",
      "coupons", "coupon_redemptions", "store_payment_settings", "restaurant_settings",
      "premises_settings", "delivery_settings", "delivery_zones", "admin_operations",
      "api_rate_limits", "incidents", "order_reviews", "product_channel_prices",
    ]) expect(bloco).toContain(`'${t}'`);
    for (const t of ["products", "categories", "store_promotion_settings", "delivery_areas"])
      expect(bloco).not.toContain(`'${t}'`);
  });

  it("meus pedidos usa rota autenticada, sem dados pessoais", () => {
    const route = read("app/api/orders/mine/route.ts");
    expect(route).toContain("auth.getUser(");
    expect(route).toContain("email_confirmed_at");
    expect(route).toContain('.eq("customer_email", email)');
    expect(route).toContain(
      '"id, status, total, created_at, order_items(quantity, products(name))"'
    );
    const page = read("app/pedidos/page.tsx");
    expect(page).toContain('fetch("/api/orders/mine"');
    expect(page).not.toContain('.from("orders")');
  });
});
