"use client";

import { MessageCircle } from "lucide-react";
import { notifyCustomerStatus, trackingUrl } from "@/lib/whatsapp-notify";

// "Avisar cliente no WhatsApp": abre wa.me do cliente com a mensagem
// do status atual + link de acompanhamento. Sem API paga; quando a
// API oficial entrar, troca-se notifyCustomerStatus (lib/whatsapp-notify).
export function WhatsAppStatusButton({
  order,
  className = "",
}: {
  order: {
    id: string;
    status: string;
    customer_name?: string | null;
    customer_phone?: string | null;
    access_token?: string | null;
  };
  className?: string;
}) {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const notify = notifyCustomerStatus({
    customerPhone: order.customer_phone,
    orderId: order.id,
    status: order.status,
    customerName: order.customer_name,
    trackingUrl: origin
      ? trackingUrl(origin, order.id, order.access_token)
      : null,
  });
  if (!notify) return null;
  return (
    <a
      href={notify.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm font-bold transition ${className}`}
    >
      <MessageCircle className="w-4 h-4" />
      Avisar cliente no WhatsApp
    </a>
  );
}
