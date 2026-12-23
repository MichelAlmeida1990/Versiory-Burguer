import { describe, it, expect } from "vitest";
import {
  validateReview,
  reviewSummary,
  normalizeRepurchaseConfig,
  repurchaseCouponCode,
  etaLabel,
  RetentionError,
} from "../lib/retention";
import {
  whatsappNumber,
  buildWhatsAppLink,
  statusMessage,
  notifyCustomerStatus,
  trackingUrl,
} from "../lib/whatsapp-notify";
import { couponDiscountCents, CouponError, type CouponRow } from "../lib/coupons";
import { isStaleCart } from "../lib/last-order";

describe("validateReview", () => {
  it("aceita nota 1-5, filtra tags e limita comentário", () => {
    const r = validateReview({
      rating: 5,
      tags: ["rapido", "tag-inventada", "rapido"],
      comment: "  muito bom  ",
    });
    expect(r).toEqual({ rating: 5, tags: ["rapido"], comment: "muito bom" });
  });
  it("rejeita nota fora de 1-5", () => {
    expect(() => validateReview({ rating: 0 })).toThrow(RetentionError);
    expect(() => validateReview({ rating: 6 })).toThrow(RetentionError);
    expect(() => validateReview({ rating: "x" })).toThrow(RetentionError);
  });
});

describe("reviewSummary", () => {
  it("sem avaliações, média null (nada inventado)", () => {
    expect(reviewSummary([])).toEqual({ average: null, count: 0 });
  });
  it("média com 1 casa e quantidade", () => {
    expect(reviewSummary([5, 4, 5])).toEqual({ average: 4.7, count: 3 });
  });
});

describe("cupom de recompra", () => {
  it("config desligada ou inválida vira null", () => {
    expect(normalizeRepurchaseConfig({ repurchase_enabled: false })).toBeNull();
    expect(
      normalizeRepurchaseConfig({ repurchase_enabled: true, repurchase_value: 0 })
    ).toBeNull();
    expect(
      normalizeRepurchaseConfig({
        repurchase_enabled: true, repurchase_type: "percent", repurchase_value: 150,
      })
    ).toBeNull();
  });
  it("config válida normaliza validade", () => {
    expect(
      normalizeRepurchaseConfig({
        repurchase_enabled: true, repurchase_type: "percent",
        repurchase_value: 10, repurchase_valid_days: 15,
      })
    ).toEqual({ enabled: true, discountType: "percent", discountValue: 10, validDays: 15 });
  });
  it("código VOLTA-XXXXXXXXXX (crypto, 10 chars)", () => {
    expect(repurchaseCouponCode("abc234defg")).toBe("VOLTA-ABC234DEFG");
    expect(repurchaseCouponCode()).toMatch(/^VOLTA-[A-Z2-9]{10}$/);
  });
  it("cupom vinculado só vale para o telefone dono", () => {
    const coupon: CouponRow = {
      id: "c9", code: "VOLTA-ABC234", discount_type: "percent",
      discount_value: 10, min_subtotal: 0, max_uses_per_phone: 1,
      starts_at: null, expires_at: null, active: true,
      bound_phone: "11999998888",
    };
    expect(
      couponDiscountCents({ coupon, subtotalCents: 5000, usesByPhone: 0, phone: "11999998888" })
    ).toBe(500);
    expect(() =>
      couponDiscountCents({ coupon, subtotalCents: 5000, usesByPhone: 0, phone: "11888887777" })
    ).toThrow(CouponError);
    expect(() =>
      couponDiscountCents({ coupon, subtotalCents: 5000, usesByPhone: 0 })
    ).toThrow(CouponError);
  });
});

describe("etaLabel", () => {
  it("só com faixa cadastrada", () => {
    expect(etaLabel(30, 45)).toBe("30–45 min");
    expect(etaLabel(null, 45)).toBe("até 45 min");
    expect(etaLabel(null, null)).toBeNull();
    expect(etaLabel(0, -1)).toBeNull();
  });
});

describe("whatsapp", () => {
  it("normaliza telefone BR", () => {
    expect(whatsappNumber("(11) 99999-8888")).toBe("5511999998888");
    expect(whatsappNumber("5511999998888")).toBe("5511999998888");
    expect(whatsappNumber("123")).toBeNull();
    expect(whatsappNumber("")).toBeNull();
  });
  it("link wa.me com mensagem codificada", () => {
    const url = buildWhatsAppLink("11999998888", "Olá! Pedido #abc");
    expect(url).toContain("https://wa.me/5511999998888?text=");
    expect(url).toContain(encodeURIComponent("Olá! Pedido #abc"));
  });
  it("mensagem de status com link de acompanhamento", () => {
    const msg = statusMessage({
      orderId: "12345678-aaaa",
      status: "delivering",
      customerName: "Maria Silva",
      trackingUrl: trackingUrl("https://loja.exemplo/", "12345678-aaaa", "tok"),
    });
    expect(msg).toContain("Maria");
    expect(msg).toContain("saiu para entrega");
    expect(msg).toContain("https://loja.exemplo/pedidos/12345678-aaaa?token=tok");
  });
  it("notifyCustomerStatus devolve link ou null sem telefone", () => {
    expect(
      notifyCustomerStatus({ customerPhone: "11999998888", orderId: "o1", status: "ready" })?.channel
    ).toBe("wa.me");
    expect(
      notifyCustomerStatus({ customerPhone: null, orderId: "o1", status: "ready" })
    ).toBeNull();
  });
});

describe("sacola antiga", () => {
  it("só lembra com itens e idade acima do limiar", () => {
    expect(isStaleCart(2, 3)).toBe(true);
    expect(isStaleCart(2, 1)).toBe(false);
    expect(isStaleCart(0, 10)).toBe(false);
    expect(isStaleCart(2, null)).toBe(false);
  });
});
