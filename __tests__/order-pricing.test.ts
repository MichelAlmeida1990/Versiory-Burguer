import { describe, it, expect } from "vitest";
import { priceOrder, PricingError, pixDiscountCents } from "../lib/order-pricing";

const products = [
  { id: "burger", name: "Burger", price: 40, available: true, track_stock: false, stock_quantity: null },
  { id: "fritas", name: "Fritas", price: 15.9, available: true, track_stock: true, stock_quantity: 3 },
  { id: "off", name: "Indisponível", price: 10, available: false, track_stock: false, stock_quantity: null },
];
const optionValues = [
  { id: "bacon", option_id: "adicionais", name: "Bacon", price_modifier: 6, available: true, product_id: "burger", option_name: "Adicionais" },
  { id: "queijo-off", option_id: "adicionais", name: "Queijo", price_modifier: 4, available: false, product_id: "burger", option_name: "Adicionais" },
];
const base = { products, optionValues, deliveryType: "delivery", paymentMethod: "cash" };

describe("priceOrder — precificação no servidor", () => {
  it("recalcula subtotal + taxa a partir do catálogo", () => {
    const r = priceOrder({ ...base, items: [{ product_id: "burger", quantity: 1 }] });
    expect(r.subtotal).toBe(40);
    expect(r.deliveryFee).toBe(5);
    expect(r.total).toBe(45);
    expect(r.items[0].price).toBe(40);
  });

  it("rejeita total adulterado de R$ 0,01 em pedido de R$ 40", () => {
    expect(() =>
      priceOrder({ ...base, items: [{ product_id: "burger", quantity: 1 }], clientTotal: 0.01 })
    ).toThrowError(PricingError);
    try {
      priceOrder({ ...base, items: [{ product_id: "burger", quantity: 1 }], clientTotal: 0.01 });
    } catch (e: any) {
      expect(e.status).toBe(409);
    }
  });

  it("ignora price do cliente e usa o do banco", () => {
    const r = priceOrder({
      ...base,
      items: [{ product_id: "burger", quantity: 2, price: 0.01 } as any],
    });
    expect(r.items[0].price).toBe(40);
    expect(r.total).toBe(85);
  });

  it("aplica desconto Pix de 5% no servidor", () => {
    const r = priceOrder({ ...base, paymentMethod: "pix", items: [{ product_id: "burger", quantity: 1 }] });
    expect(r.discount).toBe(2.25);
    expect(r.total).toBe(42.75);
  });

  it("arredondamento Pix: R$ 5,90 → desconto R$ 0,30, total R$ 5,60 (tela = servidor)", () => {
    expect(pixDiscountCents(590)).toBe(30);
    expect(590 - pixDiscountCents(590)).toBe(560);
    const r = priceOrder({
      ...base, deliveryType: "pickup", paymentMethod: "pix",
      items: [{ product_id: "agua", quantity: 1 }],
      products: [{ id: "agua", name: "Água", price: 5.9, available: true, track_stock: false, stock_quantity: null }],
    });
    expect(r.discount).toBe(0.3);
    expect(r.total).toBe(5.6);
  });

  it("retirada/mesa não cobra taxa", () => {
    const r = priceOrder({ ...base, deliveryType: "pickup", items: [{ product_id: "burger", quantity: 1 }] });
    expect(r.deliveryFee).toBe(0);
    expect(r.total).toBe(40);
  });

  it("soma adicional pelo modificador do banco, não do cliente", () => {
    const r = priceOrder({
      ...base,
      items: [{ product_id: "burger", quantity: 1, options: [{ option_id: "adicionais", option_value_id: "bacon", price_modifier: 0 }] }],
    });
    expect(r.items[0].price).toBe(46);
    expect(r.items[0].options[0].price_modifier).toBe(6);
  });

  it("rejeita produto inexistente, indisponível e opção de outro produto", () => {
    expect(() => priceOrder({ ...base, items: [{ product_id: "nada", quantity: 1 }] })).toThrow();
    expect(() => priceOrder({ ...base, items: [{ product_id: "off", quantity: 1 }] })).toThrow();
    expect(() =>
      priceOrder({ ...base, items: [{ product_id: "fritas", quantity: 1, options: [{ option_value_id: "bacon" }] }] })
    ).toThrow();
    expect(() =>
      priceOrder({ ...base, items: [{ product_id: "burger", quantity: 1, options: [{ option_value_id: "queijo-off" }] }] })
    ).toThrow();
  });

  it("valida quantidade (zero, negativa, fracionária, absurda)", () => {
    for (const q of [0, -1, 1.5, 1000, "2", null]) {
      expect(() => priceOrder({ ...base, items: [{ product_id: "burger", quantity: q }] })).toThrow();
    }
  });

  it("rejeita quantidade acima do estoque rastreado", () => {
    expect(() => priceOrder({ ...base, items: [{ product_id: "fritas", quantity: 4 }] })).toThrow();
    expect(priceOrder({ ...base, items: [{ product_id: "fritas", quantity: 3 }] }).subtotal).toBe(47.7);
  });

  it("aceita total declarado que bate (tolerância de 1 centavo)", () => {
    const r = priceOrder({ ...base, paymentMethod: "pix", items: [{ product_id: "burger", quantity: 1 }], clientTotal: 42.75 });
    expect(r.total).toBe(42.75);
  });
});
