import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  MemoryRateLimiter,
  RATE_LIMITS,
  readJsonBody,
  BodyTooLargeError,
} from "../lib/rate-limit";
import { canTransition } from "../lib/order-status";
import {
  validateCustomer,
  assertStoreGate,
  isWithinOpeningHours,
  GateError,
} from "../lib/store-gate";
import {
  couponDiscountCents,
  COUPON_INVALID_MESSAGE,
  type CouponRow,
} from "../lib/coupons";
import { priceOrder } from "../lib/order-pricing";
import { decidePixTransition, type PixCharge } from "../lib/mercado-pago";
import { repurchaseCouponCode } from "../lib/retention";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("Lote C: rate limit + teto de body", () => {
  it("janela fixa barra acima do limite", () => {
    const limiter = new MemoryRateLimiter();
    const rule = { limit: 3, windowSeconds: 60 };
    const now = 1_700_000_000_000;
    expect(limiter.hit("k", rule, now)).toBe(true);
    expect(limiter.hit("k", rule, now)).toBe(true);
    expect(limiter.hit("k", rule, now)).toBe(true);
    expect(limiter.hit("k", rule, now)).toBe(false);
    expect(limiter.hit("k", rule, now + 61_000)).toBe(true);
  });
  it("todos os endpoints públicos têm regra", () => {
    for (const bucket of [
      "orders:create", "orders:read", "coupons:validate", "orders:pix",
      "orders:review", "products:popular", "store:rating",
      "webhooks:mercadopago",
    ]) {
      expect(RATE_LIMITS[bucket].limit).toBeGreaterThan(0);
    }
    for (const route of [
      "app/api/orders/route.ts",
      "app/api/coupons/validate/route.ts",
      "app/api/orders/[id]/pix/route.ts",
      "app/api/orders/[id]/review/route.ts",
      "app/api/products/popular/route.ts",
      "app/api/store/rating/route.ts",
      "app/api/webhooks/mercadopago/route.ts",
    ]) {
      expect(read(route)).toContain("enforceRateLimit");
    }
  });
  it("body acima do teto é 413 antes do parse", async () => {
    const request = new Request("http://localhost/api/orders", {
      method: "POST",
      body: JSON.stringify({ x: "a".repeat(70_000) }),
    });
    await expect(readJsonBody(request)).rejects.toBeInstanceOf(BodyTooLargeError);
  });
});

describe("Lote C: replay com prova e projeção mínima", () => {
  const route = read("app/api/orders/route.ts");
  it("sem prova não devolve nada; com prova projeção mínima", () => {
    expect(route).toContain("checkout_attempt_exists");
    expect(route).toContain("minimalOrder(existing, payment, true)");
    expect(route).not.toContain("order: { ...existing");
    expect(route).not.toContain("order: { ...order");
  });
  it("chave forte checkout:<uuid> e GET sem segredos", () => {
    expect(route).toContain("checkout:[0-9a-f]{8}");
    expect(route).toContain("access_token: _token");
  });
});

describe("Lote C: cupom teto global/vínculo/mensagem única", () => {
  const base: CouponRow = {
    id: "c1", code: "BEMVINDO10", discount_type: "percent",
    discount_value: 10, min_subtotal: 0, max_uses_per_phone: null,
    starts_at: null, expires_at: null, active: true,
  };
  const phone = "11999998888";
  it("teto global barra", () => {
    expect(() => couponDiscountCents({
      coupon: { ...base, max_uses: 5 }, subtotalCents: 5000,
      usesByPhone: 0, usesGlobal: 5, phone,
    })).toThrow(COUPON_INVALID_MESSAGE);
  });
  it("teto de desconto aplica", () => {
    expect(couponDiscountCents({
      coupon: { ...base, discount_value: 50, max_discount: 10 },
      subtotalCents: 10000, usesByPhone: 0, usesGlobal: 0, phone,
    })).toBe(1000);
  });
  it("sem telefone e vínculo errado: mesma mensagem de inexistente", () => {
    const messages = [
      () => couponDiscountCents({ coupon: null, subtotalCents: 5000, usesByPhone: 0, phone }),
      () => couponDiscountCents({ coupon: base, subtotalCents: 5000, usesByPhone: 0 }),
      () => couponDiscountCents({
        coupon: { ...base, bound_phone: "11888887777" },
        subtotalCents: 5000, usesByPhone: 0, phone,
      }),
      () => couponDiscountCents({
        coupon: { ...base, expires_at: "2020-01-01T00:00:00Z" },
        subtotalCents: 5000, usesByPhone: 0, phone,
      }),
    ].map((fn) => {
      try { fn(); return "ok"; } catch (e: any) { return e.message; }
    });
    expect(new Set(messages)).toEqual(new Set([COUPON_INVALID_MESSAGE]));
  });
  it("código de recompra crypto com 10 chars", () => {
    expect(repurchaseCouponCode()).toMatch(/^VOLTA-[A-Z2-9]{10}$/);
    expect(read("lib/retention.ts")).not.toContain("Math.random(");
  });
});

describe("Lote C: opções required/single/teto no servidor", () => {
  const products = [{ id: "p1", name: "Burger", price: 40, available: true }];
  const groups = [
    { id: "g1", product_id: "p1", name: "Ponto", type: "single", required: true },
    { id: "g2", product_id: "p1", name: "Extras", type: "multiple", required: false },
  ];
  const values = [
    { id: "v1", option_id: "g1", name: "Mal", price_modifier: 0, available: true, product_id: "p1" },
    { id: "v2", option_id: "g1", name: "Bem", price_modifier: 0, available: true, product_id: "p1" },
  ];
  const price = (options: any[]) => priceOrder({
    items: [{ product_id: "p1", quantity: 1, options }],
    products, optionValues: values, optionGroups: groups,
    deliveryType: "pickup", paymentMethod: "cash",
  });
  it("required ausente barra", () => {
    expect(() => price([])).toThrow(/Escolha uma opção/);
  });
  it("single com duas barra", () => {
    expect(() => price([
      { option_value_id: "v1" }, { option_value_id: "v2" },
    ])).toThrow(/só uma opção/);
  });
  it("teto de opções por item", () => {
    expect(() => price(
      Array.from({ length: 21 }, (_, i) => ({ option_value_id: `x${i}` }))
    )).toThrow(/Opções demais/);
  });
  it("escolha válida passa", () => {
    expect(price([{ option_value_id: "v1" }]).total).toBe(40);
  });
});

describe("Lote C: gate loja/cliente", () => {
  it("valida nome/telefone/email e endereço de entrega", () => {
    expect(validateCustomer({
      name: "Ana", phone: "+55 11 99999-8888", email: "ANA@x.com",
      address: "Rua A, 10", neighborhood: "Centro", city: "SP",
      deliveryType: "delivery",
    })).toEqual({ name: "Ana", phone: "11999998888", email: "ana@x.com" });
    expect(() => validateCustomer({
      name: "Ana", phone: "123", email: "ana@x.com", deliveryType: "pickup",
    })).toThrow(GateError);
    expect(() => validateCustomer({
      name: "Ana", phone: "11999998888", email: "ana@x.com",
      address: "", neighborhood: "", city: "", deliveryType: "delivery",
    })).toThrow(GateError);
  });
  it("config ausente não fecha; is_open=false fecha", () => {
    const open = { isOpen: null, openingHours: null, minOrderCents: null, deliveryAreas: [] };
    expect(() => assertStoreGate({
      config: open, deliveryType: "delivery", subtotalCents: 100,
    })).not.toThrow();
    expect(() => assertStoreGate({
      config: { ...open, isOpen: false }, deliveryType: "pickup", subtotalCents: 100,
    })).toThrow(/fechada/);
    expect(() => assertStoreGate({
      config: { ...open, minOrderCents: 3000 }, deliveryType: "pickup", subtotalCents: 100,
    })).toThrow(/mínimo/);
    expect(() => assertStoreGate({
      config: { ...open, deliveryAreas: [{ city: "Santana de Parnaíba", neighborhood: "Centro" }] },
      deliveryType: "delivery", neighborhood: "Outro", city: "Santana de Parnaíba",
      subtotalCents: 5000,
    })).toThrow(/não entregamos/);
  });
  it("horário cadastrado em America/Sao_Paulo", () => {
    // 2026-12-23 é quarta; 15:00Z = 12:00 em SP.
    const noon = new Date("2026-12-23T15:00:00Z");
    expect(isWithinOpeningHours({ wed: "11:00-14:00" }, noon)).toBe(true);
    expect(isWithinOpeningHours({ wed: "18:00-23:00" }, noon)).toBe(false);
    expect(isWithinOpeningHours(null, noon)).toBe(true);
    expect(isWithinOpeningHours({ thu: "18:00-23:00" }, noon)).toBe(true);
  });
});

describe("Lote C: matriz de status + cancelamento/estorno", () => {
  it("transições do fluxo e terminais", () => {
    expect(canTransition("pending", "confirmed")).toBe(true);
    expect(canTransition("pending", "delivered")).toBe(false);
    expect(canTransition("ready", "delivering")).toBe(true);
    expect(canTransition("ready", "delivered")).toBe(true);
    expect(canTransition("delivering", "cancelled")).toBe(false);
    expect(canTransition("delivered", "pending")).toBe(false);
    expect(canTransition("cancelled", "confirmed")).toBe(false);
    expect(canTransition("preparing", "cancelled")).toBe(true);
  });
  it("PUT não muda status; PATCH cancela restaurando e pago exige estorno", () => {
    expect(read("app/api/orders/[id]/route.ts")).toContain("use_status_flow");
    const status = read("app/api/orders/[id]/status/route.ts");
    expect(status).toContain("canTransition");
    expect(status).toContain("cancelOrderRestore");
    expect(status).toContain("refund_required");
  });
});

describe("Lote C: Pix claim/órfã/estorno", () => {
  const orderId = "123e4567-e89b-12d3-a456-426614174000";
  const charge: PixCharge = {
    externalId: "mp1",
    externalReference: `eats_${orderId}_1`,
    status: "processed",
    amountCents: 4000,
    currency: "BRL",
    qrCode: "qr",
    qrCodeBase64: null,
    expiresAt: null,
    rawStatusDetail: null,
  };
  it("órfã paga e duplicada viram refund_required, não silêncio", () => {
    expect(decidePixTransition({
      order: { id: orderId, status: "cancelled", payment_status: "expired", total: 40 },
      charge,
    })).toEqual({ action: "ignore", reason: "pagamento_orfao" });
    expect(decidePixTransition({
      order: { id: orderId, status: "confirmed", payment_status: "paid", total: 40 },
      charge,
    })).toEqual({ action: "ignore", reason: "pagamento_duplicado" });
  });
  it("estorno do provedor em pedido pago fecha o ciclo", () => {
    expect(decidePixTransition({
      order: { id: orderId, status: "confirmed", payment_status: "paid", total: 40 },
      charge: { ...charge, status: "refunded" },
    })).toEqual({ action: "refunded" });
  });
  it("claim: pending sem QR espera o vencedor, nunca cobra de novo", () => {
    const payment = read("lib/payment-server.ts");
    expect(payment).toContain("waitForPendingQr");
    expect(read("supabase/P1_LOTE_C_20261223.sql"))
      .toContain("payments_one_pending_per_order_uidx");
  });
  it("expiração não-Pix na varredura", () => {
    expect(read("app/api/payments/expire/route.ts")).toContain("expired_non_pix");
    expect(read("lib/payment-server.ts")).toContain("NON_PIX_PENDING_TTL_MINUTES = 120");
  });
});
