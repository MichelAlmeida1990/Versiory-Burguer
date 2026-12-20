import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import { priceOrder } from "../lib/order-pricing";
import {
  decidePixTransition,
  mercadoPagoConfig,
  normalizePixOrder,
  parsePixExternalReference,
  PaymentConfigError,
  pixExternalReference,
  verifyMercadoPagoSignature,
} from "../lib/mercado-pago";

const products = [
  { id: "burger", name: "Burger", price: 40, available: true, track_stock: false, stock_quantity: null },
];

describe("canal próprio no centro", () => {
  it("preço por canal substitui base só naquele canal", () => {
    const own = priceOrder({
      items: [{ product_id: "burger", quantity: 1 }],
      products, optionValues: [], deliveryType: "pickup", paymentMethod: "cash",
      channel: "own",
      channelPrices: [{ product_id: "burger", channel: "ifood", price: 52 }],
    });
    const ifood = priceOrder({
      items: [{ product_id: "burger", quantity: 1 }],
      products, optionValues: [], deliveryType: "pickup", paymentMethod: "cash",
      channel: "ifood",
      channelPrices: [{ product_id: "burger", channel: "ifood", price: 52 }],
    });
    expect(own.total).toBe(40);
    expect(ifood.total).toBe(52);
  });

  it("cupom e desconto Pix próprios não vazam para marketplace", () => {
    const r = priceOrder({
      items: [{ product_id: "burger", quantity: 1 }],
      products, optionValues: [], deliveryType: "delivery", paymentMethod: "pix",
      channel: "99food", couponDiscountCents: 1000, freeShippingMinCents: 100,
    });
    expect(r.discount).toBe(0);
    expect(r.freeShipping).toBe(false);
    expect(r.total).toBe(45);
  });

  it("estoque soma linhas repetidas do mesmo produto", () => {
    expect(() => priceOrder({
      items: [
        { product_id: "burger", quantity: 3 },
        { product_id: "burger", quantity: 3 },
      ],
      products: [{ ...products[0], track_stock: true, stock_quantity: 5 }],
      optionValues: [], deliveryType: "pickup", paymentMethod: "cash",
    })).toThrow(/Estoque insuficiente/);
  });

  it("item indisponível no canal é rejeitado", () => {
    expect(() => priceOrder({
      items: [{ product_id: "burger", quantity: 1 }],
      products, optionValues: [], deliveryType: "pickup", paymentMethod: "cash",
      channel: "keeta",
      channelPrices: [{ product_id: "burger", channel: "keeta", price: 50, available: false }],
    })).toThrow();
  });
});

describe("Pix fail-closed", () => {
  it("sem flag/token/secret/env coerentes não abre", () => {
    expect(() => mercadoPagoConfig({})).toThrow(PaymentConfigError);
    expect(() => mercadoPagoConfig({
      MP_PIX_ENABLED: "true", MP_ACCESS_TOKEN: "APP_USR-x",
      MP_WEBHOOK_SECRET: "s", MP_ENV: "test",
    })).toThrow(PaymentConfigError);
    expect(mercadoPagoConfig({
      MP_PIX_ENABLED: "true", MP_ACCESS_TOKEN: "APP_USR-x",
      MP_WEBHOOK_SECRET: "s", MP_ENV: "production",
    }).env).toBe("production");
  });

  it("external_reference só com caracteres aceitos pelo MP e round-trip", () => {
    const ref = pixExternalReference("123e4567-e89b-12d3-a456-426614174000", 2);
    expect(ref).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(parsePixExternalReference(ref)).toEqual({
      orderId: "123e4567-e89b-12d3-a456-426614174000",
      attempt: 2,
    });
  });

  it("normaliza QR da Orders API", () => {
    const charge = normalizePixOrder({
      id: "ORD1", status: "action_required", external_reference: "eats_123e4567-e89b-12d3-a456-426614174000_1",
      total_amount: "42.75", currency_id: "BRL",
      transactions: { payments: [{ amount: "42.75", payment_method: { qr_code: "copia", qr_code_base64: "abc" } }] },
    });
    expect(charge.amountCents).toBe(4275);
    expect(charge.qrCode).toBe("copia");
  });

  it("só paga com referência/valor/moeda conferindo e não ressuscita cancelado", () => {
    const order = {
      id: "123e4567-e89b-12d3-a456-426614174000",
      status: "pending", payment_status: "pending", total: 42.75,
    };
    const charge = {
      externalId: "ORD1", externalReference: `eats_${order.id}_1`,
      status: "processed", amountCents: 4275, currency: "BRL",
      qrCode: null, qrCodeBase64: null, expiresAt: null, rawStatusDetail: null,
    };
    expect(decidePixTransition({ order, charge })).toEqual({ action: "paid" });
    expect(decidePixTransition({ order, charge: { ...charge, amountCents: 100 } }).action).toBe("ignore");
    expect(decidePixTransition({
      order: { ...order, status: "cancelled", payment_status: "expired" }, charge,
    }).action).toBe("ignore");
    expect(decidePixTransition({
      order: { ...order, payment_status: "paid" }, charge: { ...charge, status: "expired" },
    }).action).toBe("ignore");
  });

  it("assinatura webhook valida manifest com id minúsculo e rejeita replay velho", () => {
    const secret = "segredo";
    const ts = String(Math.floor(Date.now() / 1000));
    const manifest = `id:ordabc;request-id:req1;ts:${ts};`;
    const v1 = createHmac("sha256", secret).update(manifest).digest("hex");
    expect(verifyMercadoPagoSignature({
      secret, dataId: "ORDABC", requestId: "req1",
      signatureHeader: `ts=${ts},v1=${v1}`,
    })).toBe(true);
    expect(verifyMercadoPagoSignature({
      secret, dataId: "ORDABC", requestId: "req1",
      signatureHeader: `ts=${ts},v1=${"0".repeat(64)}`,
    })).toBe(false);
    const oldTs = String(Math.floor(Date.now() / 1000) - 3600);
    const oldV1 = createHmac("sha256", secret)
      .update(`id:ordabc;request-id:req1;ts:${oldTs};`).digest("hex");
    expect(verifyMercadoPagoSignature({
      secret, dataId: "ORDABC", requestId: "req1",
      signatureHeader: `ts=${oldTs},v1=${oldV1}`,
    })).toBe(false);
  });
});
