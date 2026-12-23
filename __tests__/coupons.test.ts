import { describe, it, expect } from "vitest";
import { couponDiscountCents, CouponError, type CouponRow } from "../lib/coupons";
import { priceOrder } from "../lib/order-pricing";

const base: CouponRow = {
  id: "c1", code: "BEMVINDO10", discount_type: "percent",
  discount_value: 10, min_subtotal: 0, max_uses_per_phone: null,
  starts_at: null, expires_at: null, active: true,
};

describe("couponDiscountCents", () => {
  it("percentual sobre o subtotal", () => {
    expect(couponDiscountCents({ coupon: base, subtotalCents: 5000, usesByPhone: 0, phone: "11999998888" })).toBe(500);
  });
  it("fixo limitado ao subtotal", () => {
    const c = { ...base, discount_type: "fixed" as const, discount_value: 20 };
    expect(couponDiscountCents({ coupon: c, subtotalCents: 1500, usesByPhone: 0, phone: "11999998888" })).toBe(1500);
  });
  it("rejeita expirado, inativo e abaixo do mínimo", () => {
    expect(() => couponDiscountCents({
      coupon: { ...base, expires_at: "2020-01-01T00:00:00Z" },
      subtotalCents: 5000, usesByPhone: 0, phone: "11999998888",
    })).toThrow(CouponError);
    expect(() => couponDiscountCents({
      coupon: { ...base, active: false }, subtotalCents: 5000, usesByPhone: 0, phone: "11999998888",
    })).toThrow(CouponError);
    expect(() => couponDiscountCents({
      coupon: { ...base, min_subtotal: 60 }, subtotalCents: 5000, usesByPhone: 0, phone: "11999998888",
    })).toThrow(CouponError);
  });
  it("respeita limite por telefone", () => {
    expect(() => couponDiscountCents({
      coupon: { ...base, max_uses_per_phone: 1 },
      subtotalCents: 5000, usesByPhone: 1, phone: "11999998888",
    })).toThrow(CouponError);
  });
});

describe("priceOrder com cupom e frete grátis", () => {
  const products = [{ id: "p1", name: "Burger", price: 40, available: true }];
  const items = [{ product_id: "p1", quantity: 2 }];
  it("frete grátis a partir do mínimo, cupom antes do Pix", () => {
    const priced = priceOrder({
      items, products, optionValues: [],
      deliveryType: "delivery", paymentMethod: "pix",
      couponDiscountCents: 800, freeShippingMinCents: 6000,
    });
    expect(priced.subtotal).toBe(80);
    expect(priced.freeShipping).toBe(true);
    expect(priced.deliveryFee).toBe(0);
    // (80 - 8) * 0.95 = 68.40
    expect(priced.total).toBe(68.4);
    expect(priced.couponDiscount).toBe(8);
  });
  it("abaixo do mínimo cobra taxa; retirada nunca cobra", () => {
    const below = priceOrder({
      items: [{ product_id: "p1", quantity: 1 }], products, optionValues: [],
      deliveryType: "delivery", paymentMethod: "cash",
      freeShippingMinCents: 6000,
    });
    expect(below.deliveryFee).toBe(5);
    const pickup = priceOrder({
      items, products, optionValues: [],
      deliveryType: "pickup", paymentMethod: "cash",
      freeShippingMinCents: 6000,
    });
    expect(pickup.deliveryFee).toBe(0);
    expect(pickup.freeShipping).toBe(false);
  });
});
