// Notificação de status via WhatsApp — sem API paga por enquanto.
//
// Hoje: deep link wa.me com mensagem pronta (a loja toca e envia).
// Amanhã: trocar o corpo de `notifyCustomerStatus` pela API oficial
// (template utility) sem mudar quem chama. Nenhuma credencial é
// exigida nesta etapa.

import { normalizePhone } from "./coupons";

/** Telefone BR -> formato wa.me (DDI 55 + DDD + número) ou null. */
export function whatsappNumber(raw: unknown): string | null {
  let digits = normalizePhone(raw);
  if (!digits) return null;
  if (digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (digits.length < 12 || digits.length > 13) return null;
  if (!digits.startsWith("55")) return null;
  return digits;
}

export function buildWhatsAppLink(phone: unknown, message: string): string | null {
  const number = whatsappNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

const STATUS_MESSAGES: Record<string, string> = {
  pending: "recebemos seu pedido e já vamos confirmar",
  confirmed: "seu pedido foi confirmado",
  preparing: "seu pedido está sendo preparado",
  ready: "seu pedido está pronto",
  delivering: "seu pedido saiu para entrega",
  delivered: "seu pedido foi entregue. Bom apetite!",
  cancelled: "seu pedido foi cancelado. Qualquer dúvida, fale com a gente",
};

export function statusMessage(params: {
  orderId: string;
  status: string;
  customerName?: string | null;
  trackingUrl?: string | null;
  storeName?: string;
}): string {
  const first = (params.customerName || "").trim().split(" ")[0];
  const greeting = first ? `Olá, ${first}! ` : "Olá! ";
  const what =
    STATUS_MESSAGES[params.status] || `o status do seu pedido mudou para ${params.status}`;
  const store = params.storeName || "Versiory Eats";
  let msg = `${greeting}Aqui é da ${store}: ${what} (pedido #${params.orderId.slice(0, 8)}).`;
  if (params.trackingUrl) {
    msg += `\nAcompanhe aqui: ${params.trackingUrl}`;
  }
  return msg;
}

/** Link de acompanhamento compartilhável (com token do pedido). */
export function trackingUrl(origin: string, orderId: string, token?: string | null): string {
  const base = `${origin.replace(/\/$/, "")}/pedidos/${orderId}`;
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

/**
 * Ponto único de notificação ao cliente. Retorna o link wa.me para a
 * loja abrir/enviar; quando a API oficial entrar, este é o lugar.
 */
export function notifyCustomerStatus(params: {
  customerPhone: unknown;
  orderId: string;
  status: string;
  customerName?: string | null;
  trackingUrl?: string | null;
  storeName?: string;
}): { channel: "wa.me"; url: string } | null {
  const url = buildWhatsAppLink(
    params.customerPhone,
    statusMessage(params)
  );
  return url ? { channel: "wa.me", url } : null;
}

/** Botão do cliente: falar com a loja com contexto do pedido. */
export function talkToStoreLink(params: {
  storePhone: unknown;
  orderId: string;
  status?: string;
}): string | null {
  return buildWhatsAppLink(
    params.storePhone,
    `Olá! Quero falar sobre meu pedido #${params.orderId.slice(0, 8)}${params.status ? ` (status: ${params.status})` : ""}.`
  );
}
