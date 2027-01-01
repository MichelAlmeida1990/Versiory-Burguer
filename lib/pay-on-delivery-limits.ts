// Limites do pagamento na entrega (dinheiro/cartão). Esse pedido baixa
// estoque e cupom sem pagamento antecipado, então tem teto próprio.
// Pix não passa por aqui.

export const PAY_ON_DELIVERY_MAX_UNITS_PER_ITEM = 20;
export const PAY_ON_DELIVERY_MAX_TOTAL = 1000; // reais
export const PAY_ON_DELIVERY_MAX_PENDING_PER_PHONE = 3;
export const PAY_ON_DELIVERY_PENDING_WINDOW_MINUTES = 120;

export interface LimitViolation {
  error: string;
  status: 400 | 429;
}

/** Teto por pedido. Soma as linhas do mesmo produto. */
export function checkPayOnDeliveryCap(
  items: { product_id: string; quantity: number }[],
  total: number
): LimitViolation | null {
  const units = new Map<string, number>();
  for (const item of items) {
    const sum = (units.get(item.product_id) || 0) + item.quantity;
    if (sum > PAY_ON_DELIVERY_MAX_UNITS_PER_ITEM) {
      return {
        error: `Pagando na entrega, o máximo é ${PAY_ON_DELIVERY_MAX_UNITS_PER_ITEM} unidades por item. Para quantidades maiores, pague com Pix.`,
        status: 400,
      };
    }
    units.set(item.product_id, sum);
  }
  if (Math.round(total * 100) > PAY_ON_DELIVERY_MAX_TOTAL * 100) {
    return {
      error: "Pagando na entrega, o pedido pode ser de até R$ 1.000,00. Para valores maiores, pague com Pix.",
      status: 400,
    };
  }
  return null;
}

/** Decide pelo número de pedidos ainda pendentes do telefone na janela. */
export function checkPayOnDeliveryPendingLimit(pendingCount: number): LimitViolation | null {
  if (pendingCount < PAY_ON_DELIVERY_MAX_PENDING_PER_PHONE) return null;
  return {
    error: "Você já tem pedidos aguardando confirmação. Aguarde a loja confirmar ou pague com Pix.",
    status: 429,
  };
}
