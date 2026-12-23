// Precificação de pedidos no servidor.
//
// Regra: preço, total, taxa e desconto NUNCA vêm do cliente. O cliente
// manda apenas product_id, quantity e os ids das opções escolhidas; todo
// valor monetário é recalculado aqui a partir do catálogo (Supabase).
// Se o cliente mandar um `total` divergente do recalculado, o pedido é
// rejeitado (409) em vez de gravado com valor adulterado.
//
// Trabalha em centavos (inteiros) para não acumular erro de float.

export const DELIVERY_FEE_CENTS = 500; // R$ 5,00 — regra do servidor
export const PIX_DISCOUNT_RATE = 0.05; // 5% no Pix — regra do servidor
/** Desconto Pix em centavos — MESMA regra no servidor e na tela. */
export function pixDiscountCents(grossCents: number): number {
  return Math.round(grossCents * PIX_DISCOUNT_RATE);
}

export const MAX_QUANTITY_PER_ITEM = 99;
export const MAX_ITEMS_PER_ORDER = 50;
export const MAX_OPTIONS_PER_ITEM = 20;

export interface CatalogOptionGroup {
  id: string;
  product_id: string;
  name: string;
  type: string; // 'single' | 'multiple'
  required: boolean | null;
}

export interface CatalogProduct {
  id: string;
  name: string;
  price: number; // reais, como vem do banco (DECIMAL)
  available: boolean | null;
  track_stock?: boolean | null;
  stock_quantity?: number | null;
}

export interface CatalogOptionValue {
  id: string;
  option_id: string;
  name: string;
  price_modifier: number; // reais
  available: boolean | null;
  // product_id da opção dona deste valor (join product_options)
  product_id: string;
  option_name?: string;
}

export interface RequestedItem {
  product_id?: unknown;
  quantity?: unknown;
  options?: unknown; // [{ option_id, option_value_id }] — só ids
  observation?: unknown;
}

export interface PricedOption {
  option_id: string;
  option_value_id: string;
  name: string | null;
  value_name: string;
  price_modifier: number; // reais
}

export interface PricedItem {
  product_id: string;
  quantity: number;
  price: number; // unitário final em reais (produto + opções)
  observations: string | null;
  options: PricedOption[];
}

export type OrderChannel = "own" | "table" | "admin" | "ifood" | "99food" | "keeta";

export interface ChannelPrice {
  product_id: string;
  channel: OrderChannel;
  price: number;
  available?: boolean | null;
}

export interface PricedOrder {
  channel: OrderChannel;
  items: PricedItem[];
  subtotal: number;
  deliveryFee: number;
  discount: number; // desconto total (cupom + Pix), reais
  couponDiscount: number;
  freeShipping: boolean;
  total: number;
}

export class PricingError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const toCents = (reais: number) => Math.round(Number(reais) * 100);
const toReais = (cents: number) => cents / 100;

export function priceOrder(params: {
  items: RequestedItem[];
  products: CatalogProduct[];
  optionValues: CatalogOptionValue[];
  deliveryType: string;
  paymentMethod: string;
  clientTotal?: unknown;
  // Desconto de cupom já validado no servidor (lib/coupons), em centavos.
  couponDiscountCents?: number;
  // Mínimo (centavos) p/ frete grátis configurado pela loja; null/0 = off.
  freeShippingMinCents?: number | null;
  // Canal atribuído pelo servidor. Marketplace é módulo futuro: o
  // adaptador traduz o pedido externo e precifica aqui, nunca escreve
  // direto nas tabelas. Cupom/desconto Pix próprios só valem em "own".
  channel?: OrderChannel;
  channelPrices?: ChannelPrice[];
  // Grupos de opções do catálogo: required/single impostos aqui.
  // Ausente = chamador sem catálogo de grupos (testes/legado).
  optionGroups?: CatalogOptionGroup[];
}): PricedOrder {
  const { items, products, optionValues, deliveryType, paymentMethod } = params;
  const channel: OrderChannel = params.channel || "own";
  const channelPriceByProduct = new Map(
    (params.channelPrices || [])
      .filter((row) => row.channel === channel)
      .map((row) => [row.product_id, row])
  );

  if (!Array.isArray(items) || items.length === 0) {
    throw new PricingError("Nenhum item no pedido");
  }
  if (items.length > MAX_ITEMS_PER_ORDER) {
    throw new PricingError("Pedido com itens demais");
  }

  const productById = new Map(products.map((p) => [p.id, p]));
  const optionValueById = new Map(optionValues.map((o) => [o.id, o]));

  let subtotalCents = 0;
  const pricedItems: PricedItem[] = [];
  const requestedByProduct = new Map<string, number>();
  for (const item of items) {
    if (typeof item?.product_id === "string" && typeof item.quantity === "number") {
      requestedByProduct.set(
        item.product_id,
        (requestedByProduct.get(item.product_id) || 0) + item.quantity
      );
    }
  }

  for (const item of items) {
    const productId = typeof item?.product_id === "string" ? item.product_id : "";
    const product = productById.get(productId);
    if (!product) {
      throw new PricingError("Produto não encontrado no cardápio");
    }
    const channelPrice = channelPriceByProduct.get(product.id);
    if (product.available === false || channelPrice?.available === false) {
      throw new PricingError(`Produto indisponível: ${product.name}`);
    }

    const quantity = item.quantity;
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_QUANTITY_PER_ITEM
    ) {
      throw new PricingError(`Quantidade inválida para ${product.name}`);
    }

    if (
      product.track_stock &&
      typeof product.stock_quantity === "number" &&
      product.stock_quantity < (requestedByProduct.get(product.id) || quantity)
    ) {
      throw new PricingError(`Estoque insuficiente: ${product.name}`, 409);
    }

    // Opções: só ids são aceitos; o modificador vem do banco e a opção
    // precisa pertencer a este produto e estar disponível.
    const basePrice = channelPrice && Number.isFinite(Number(channelPrice.price)) && Number(channelPrice.price) >= 0
      ? Number(channelPrice.price)
      : product.price;
    let unitCents = toCents(basePrice);
    const pricedOptions: PricedOption[] = [];
    const requestedOptions = Array.isArray(item.options) ? item.options : [];
    if (requestedOptions.length > MAX_OPTIONS_PER_ITEM) {
      throw new PricingError(`Opções demais para ${product.name}`);
    }
    const seenOptionValues = new Set<string>();

    for (const opt of requestedOptions as any[]) {
      const valueId =
        typeof opt?.option_value_id === "string" ? opt.option_value_id : "";
      if (!valueId || seenOptionValues.has(valueId)) continue;
      seenOptionValues.add(valueId);

      const value = optionValueById.get(valueId);
      if (!value || value.product_id !== product.id) {
        throw new PricingError(`Opção inválida para ${product.name}`);
      }
      if (value.available === false) {
        throw new PricingError(`Opção indisponível: ${value.name}`);
      }
      unitCents += toCents(value.price_modifier || 0);
      pricedOptions.push({
        option_id: value.option_id,
        option_value_id: value.id,
        name: value.option_name ?? null,
        value_name: value.name,
        price_modifier: toReais(toCents(value.price_modifier || 0)),
      });
    }

    if (unitCents < 0) {
      throw new PricingError(`Preço inválido para ${product.name}`);
    }

    // required/single-choice impostos no servidor (front é só UX).
    if (params.optionGroups) {
      const selectedByGroup = new Map<string, number>();
      for (const opt of pricedOptions) {
        selectedByGroup.set(opt.option_id, (selectedByGroup.get(opt.option_id) || 0) + 1);
      }
      for (const group of params.optionGroups) {
        if (group.product_id !== product.id) continue;
        const selected = selectedByGroup.get(group.id) || 0;
        if (group.required && selected === 0) {
          throw new PricingError(`Escolha uma opção em "${group.name}" para ${product.name}`);
        }
        if (group.type === "single" && selected > 1) {
          throw new PricingError(`Escolha só uma opção em "${group.name}" para ${product.name}`);
        }
      }
    }

    subtotalCents += unitCents * quantity;
    pricedItems.push({
      product_id: product.id,
      quantity,
      price: toReais(unitCents),
      observations:
        typeof item.observation === "string" && item.observation.trim()
          ? item.observation.trim().slice(0, 500)
          : null,
      options: pricedOptions,
    });
  }

  // Frete grátis: regra da loja decidida no servidor (subtotal antes do
  // cupom). A barra "faltam R$ X" do front é só exibição.
  const freeShipping =
    channel === "own" &&
    deliveryType === "delivery" &&
    !!params.freeShippingMinCents &&
    params.freeShippingMinCents > 0 &&
    subtotalCents >= params.freeShippingMinCents;
  const deliveryFeeCents =
    deliveryType === "delivery" && !freeShipping ? DELIVERY_FEE_CENTS : 0;
  const couponDiscountCents = channel === "own"
    ? Math.max(0, Math.min(params.couponDiscountCents || 0, subtotalCents))
    : 0;
  const grossCents = subtotalCents + deliveryFeeCents - couponDiscountCents;
  const pixDiscount =
    channel === "own" && paymentMethod === "pix"
      ? pixDiscountCents(grossCents)
      : 0;
  const discountCents = couponDiscountCents + pixDiscount;
  const totalCents = grossCents - pixDiscount;

  // Divergência: se o cliente declarou um total, ele precisa bater com o
  // recalculado (tolerância de 1 centavo por arredondamento de exibição).
  // Total adulterado (ex.: R$ 0,01 num pedido de R$ 40) é rejeitado.
  if (params.clientTotal !== undefined && params.clientTotal !== null) {
    const declared = Number(params.clientTotal);
    if (!Number.isFinite(declared) || Math.abs(toCents(declared) - totalCents) > 1) {
      throw new PricingError(
        "Total divergente do cardápio. Atualize a página e tente novamente.",
        409
      );
    }
  }

  return {
    channel,
    items: pricedItems,
    subtotal: toReais(subtotalCents),
    deliveryFee: toReais(deliveryFeeCents),
    discount: toReais(discountCents),
    couponDiscount: toReais(couponDiscountCents),
    freeShipping,
    total: toReais(totalCents),
  };
}
