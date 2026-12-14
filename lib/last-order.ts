// Histórico local do último pedido (peça de novo) + idade da sacola.
// Só neste aparelho, sem disparo externo: recompra recompõe a sacola
// e o checkout revalida preços no servidor como sempre.

export interface LastOrderItem {
  product_id: string;
  name: string;
  quantity: number;
  options?: Array<{
    option_id: string;
    option_value_id: string;
    name?: string;
  }>;
}

export interface LastOrder {
  orderId: string;
  token: string | null;
  phone: string | null;
  items: LastOrderItem[];
  total: number | null;
  savedAt: number;
}

const LAST_ORDER_KEY = "versiory_last_order";
const CART_TOUCHED_KEY = "versiory_cart_touched_at";

export function saveLastOrder(order: LastOrder): void {
  if (typeof window === "undefined" || !order.orderId || order.items.length === 0) return;
  try {
    window.localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
  } catch {
    // armazenamento indisponível: peça de novo só não persiste
  }
}

export function getLastOrder(): LastOrder | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter(
      (i: any) => i && typeof i.product_id === "string" && Number(i.quantity) > 0
    );
    if (items.length === 0) return null;
    return { ...parsed, items };
  } catch {
    return null;
  }
}

/** Marca quando a sacola foi mexida (p/ lembrete de sacola antiga). */
export function touchCart(now = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CART_TOUCHED_KEY, String(now));
  } catch {}
}

export function cartAgeHours(now = Date.now()): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CART_TOUCHED_KEY);
    const touched = raw ? Number(raw) : NaN;
    if (!Number.isFinite(touched) || touched <= 0) return null;
    return Math.max(0, (now - touched) / (60 * 60 * 1000));
  } catch {
    return null;
  }
}

/** Sacola "antiga" = mexida há mais de X horas e ainda com itens. */
export function isStaleCart(itemCount: number, ageHours: number | null, thresholdHours = 2): boolean {
  return itemCount > 0 && ageHours !== null && ageHours >= thresholdHours;
}
