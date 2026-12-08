// Tokens de acesso aos pedidos (Etapa 1.1 — token por pedido).
//
// Cada pedido criado no checkout devolve um `access_token` (UUID gerado no
// banco). O token fica guardado neste aparelho, associado ao id do pedido,
// e é enviado como `?token=` ao buscar o pedido na API — sem ele, o RLS
// nega a leitura do pedido. Pedidos criados antes da API nova não têm
// token guardado e continuam pelo fluxo antigo (e-mail) até o RLS entrar.

const STORAGE_KEY = "versiory_order_tokens";

type TokenMap = Record<string, string>;

function readMap(): TokenMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const map: TokenMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.length > 0) map[key] = value;
    }
    return map;
  } catch {
    return {};
  }
}

function writeMap(map: TokenMap): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Armazenamento indisponível (ex.: modo privado): o acompanhamento
    // por token não persiste, mas o checkout continua funcionando.
  }
}

/** Guarda o token de acesso de um pedido (chamado pelo checkout). */
export function saveOrderToken(orderId: string, token: string): void {
  if (!orderId || !token) return;
  const map = readMap();
  map[orderId] = token;
  writeMap(map);
}

/** Devolve o token guardado de um pedido, ou null se não houver. */
export function getOrderToken(orderId: string): string | null {
  if (!orderId) return null;
  return readMap()[orderId] ?? null;
}

/** Lista todos os pares { id, token } guardados neste aparelho. */
export function getStoredOrderTokens(): Array<{ id: string; token: string }> {
  return Object.entries(readMap()).map(([id, token]) => ({ id, token }));
}
