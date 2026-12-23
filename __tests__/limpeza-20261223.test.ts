import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("limpeza 2026-12-23", () => {
  it("checkout: deliveryType tem fonte unica na cart store (sem taxa fantasma em retirada)", () => {
    const s = read("app/checkout/page.tsx");
    expect(s).not.toContain("formData.deliveryType");
    expect(s).not.toContain("onClickCapture");
    expect(s).toContain('const effectiveFee = cartDeliveryType === "delivery"');
    expect(s).toContain("deliveryType: cartDeliveryType,");
  });

  it("triagem #18: rotas GET com Supabase sao force-dynamic", () => {
    for (const r of [
      "app/api/admin/categories/[id]/route.ts",
      "app/api/admin/coupons/route.ts",
      "app/api/admin/settings/route.ts",
      "app/api/orders/route.ts",
      "app/api/products/popular/route.ts",
      "app/api/store/rating/route.ts",
    ]) expect(read(r)).toContain("export const dynamic = 'force-dynamic';");
  });

  it("triagem #18: KDS nao filtra pedidos pelo usuario logado", () => {
    const s = read("app/cozinha/page.tsx");
    expect(s).not.toContain('.eq("user_id"');
  });

  it("migration fecha RLS de delivery_areas e alinha espelho do Pix", () => {
    const s = read("supabase/LIMPEZA_20261223.sql");
    expect(s).toContain("alter table public.delivery_areas enable row level security");
    expect(s).toContain("delivery_areas_public_read_active");
    expect(s).toContain("Admins manage delivery areas");
    expect(s).toContain("set pix_enabled = true");
  });

  it("README diz Next 14 e Pix Mercado Pago; .env.example sem segredo", () => {
    const r = read("README.md");
    expect(r).toContain("Next.js 14");
    expect(r).not.toContain("Next.js 15");
    expect(r).toContain("Mercado Pago");
    const e = read(".env.example");
    expect(e).toContain("MP_PIX_ENABLED=false");
    expect(e).not.toMatch(/APP_USR-|TEST-\d|sbp_/);
  });
});
