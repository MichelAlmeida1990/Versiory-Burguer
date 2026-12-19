"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/utils";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { Clock, CheckCircle, Package } from "lucide-react";
import toast from "react-hot-toast";
import { MenuNavegacao } from "@/components/navigation/menu-navegacao";
import { AuthGuard } from "@/components/admin/auth-guard";
import { getAdminAuthHeaders } from "@/lib/auth-fetch";
import { WhatsAppStatusButton } from "@/components/admin/whatsapp-status-button";

interface Order {
  id: string;
  status: string;
  created_at: string;
  customer_name: string;
  customer_phone?: string | null;
  access_token?: string | null;
  order_items: Array<{
    id: string;
    quantity: number;
    observations?: string;
    products: {
      id: string;
      name: string;
      description?: string;
    };
    order_item_options?: Array<{
      id: string;
      option_value_id: string;
      product_option_values: {
        name: string;
        price_modifier: number;
      };
    }>;
  }>;
}

export default function CozinhaPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    loadOrders();
    // Atualizar a cada 3 segundos
    const interval = setInterval(loadOrders, 3000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadOrders = async () => {
    try {
      // orders.user_id é o cliente (ou null em pedido guest) — nunca filtrar
      // pelo usuário logado aqui, senão a cozinha não vê pedido nenhum.
      // Quem protege a leitura é o RLS (admin) + AuthGuard da página.
      const { data, error } = await supabase
        .from("orders")
        .select(`
          *,
          order_items (
            *,
            products (*),
            order_item_options (
              *,
              product_option_values (*)
            )
          )
        `)
        .in("status", ["pending", "confirmed", "preparing", "ready"])
        .order("created_at", { ascending: true });

      if (error) throw error;

      // Tocar som se houver novo pedido
      if (data && data.length > orders.length && soundEnabled) {
        playNotificationSound();
      }

      if (data) setOrders(data);
    } catch (error) {
      console.error("Erro ao carregar pedidos:", error);
    }
  };

  const playNotificationSound = () => {
    const audio = new Audio("/sounds/notification.mp3");
    audio.play().catch(() => {
      // Ignorar erro se não houver arquivo de som
    });
  };

  const updateStatus = async (orderId: string, newStatus: string) => {
    try {
      const response = await fetch(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(await getAdminAuthHeaders()),
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Erro ao atualizar status");
      }

      toast.success("Status atualizado!");
      loadOrders();
    } catch (error: any) {
      console.error("Erro ao atualizar status:", error);
      toast.error(error.message || "Erro ao atualizar status");
    }
  };

  return (
    <AuthGuard>
      <div className="min-h-screen bg-black text-white">
        <MenuNavegacao />
        <div className="max-w-7xl mx-auto p-3 md:p-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 md:mb-8">
            <h1 className="text-2xl md:text-4xl font-bold">Cozinha - Pedidos</h1>
            <label className="flex items-center gap-2 cursor-pointer text-sm md:text-base">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="w-4 h-4 md:w-5 md:h-5"
              />
              <span>Som de Notificação</span>
            </label>
          </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
          {orders.map((order) => (
            <div
              key={order.id}
              className={`bg-gray-900 rounded-lg p-4 md:p-6 border-2 ${
                order.status === "pending"
                  ? "border-blue-500 animate-pulse"
                  : order.status === "confirmed"
                  ? "border-yellow-500 animate-pulse"
                  : order.status === "preparing"
                  ? "border-orange-500"
                  : order.status === "ready"
                  ? "border-green-500"
                  : "border-gray-700"
              }`}
            >
              <div className="flex justify-between items-start mb-3 md:mb-4">
                <div className="flex-1">
                  <h2 className="text-xl md:text-2xl font-bold">
                    Pedido #{order.id.slice(0, 8)}
                  </h2>
                  <p className="text-gray-400 text-xs md:text-sm">
                    {formatDate(order.created_at)}
                  </p>
                  <p className="text-gray-300 mt-1 md:mt-2 text-sm md:text-base">{order.customer_name}</p>
                </div>
                {order.status === "pending" && (
                  <Clock className="w-6 h-6 md:w-8 md:h-8 text-blue-500 animate-spin flex-shrink-0 ml-2" />
                )}
                {order.status === "confirmed" && (
                  <Clock className="w-6 h-6 md:w-8 md:h-8 text-yellow-500 animate-spin flex-shrink-0 ml-2" />
                )}
                {order.status === "preparing" && (
                  <Package className="w-6 h-6 md:w-8 md:h-8 text-orange-500 flex-shrink-0 ml-2" />
                )}
                {order.status === "ready" && (
                  <CheckCircle className="w-6 h-6 md:w-8 md:h-8 text-green-500 flex-shrink-0 ml-2" />
                )}
              </div>

              <div className="space-y-3 mb-4 md:mb-6">
                {order.order_items.map((item) => (
                  <div key={item.id} className="bg-gray-800 rounded-lg p-3 md:p-4 border border-gray-700">
                    {/* Cabeçalho do item */}
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="bg-red-600 text-white px-2 py-1 rounded-full text-xs font-bold">
                            {item.quantity}x
                          </span>
                          <h3 className="font-bold text-base md:text-lg text-white">
                            {item.products.name}
                          </h3>
                        </div>
                        {item.products.description && (
                          <p className="text-gray-400 text-xs md:text-sm italic mb-2 leading-relaxed">
                            {item.products.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Adicionais/Opções */}
                    {item.order_item_options && item.order_item_options.length > 0 && (
                      <div className="bg-gray-700/50 rounded-lg p-2 mb-2">
                        <p className="text-xs font-semibold text-yellow-400 mb-1 uppercase tracking-wide">
                          Adicionais:
                        </p>
                        <div className="space-y-1">
                          {item.order_item_options.map((option) => (
                            <div key={option.id} className="flex items-center gap-2 text-xs md:text-sm">
                              <span className="text-green-400">•</span>
                              <span className="text-gray-300">{option.product_option_values.name}</span>
                              {option.product_option_values.price_modifier !== 0 && (
                                <span className="text-green-400 font-semibold">
                                  (+R${option.product_option_values.price_modifier.toFixed(2)})
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Observações */}
                    {item.observations && (
                      <div className="bg-yellow-900/30 border-l-4 border-yellow-500 px-3 py-2 rounded">
                        <p className="text-xs md:text-sm text-yellow-300 font-medium">
                          📝 Obs: {item.observations}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2">
                <WhatsAppStatusButton order={order} className="w-full" />
                <div className="flex gap-2">
                {order.status === "pending" && (
                  <button
                    onClick={() => updateStatus(order.id, "preparing")}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 px-3 md:px-4 py-2 rounded-lg font-bold transition text-sm md:text-base"
                  >
                    Iniciar Preparo
                  </button>
                )}
                {order.status === "confirmed" && (
                  <button
                    onClick={() => updateStatus(order.id, "preparing")}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 px-3 md:px-4 py-2 rounded-lg font-bold transition text-sm md:text-base"
                  >
                    Iniciar Preparo
                  </button>
                )}
                {order.status === "preparing" && (
                  <button
                    onClick={() => updateStatus(order.id, "ready")}
                    className="flex-1 bg-orange-600 hover:bg-orange-700 px-3 md:px-4 py-2 rounded-lg font-bold transition text-sm md:text-base"
                  >
                    Marcar como Pronto
                  </button>
                )}
                {order.status === "ready" && (
                  <div className="flex-1 bg-green-600 px-3 md:px-4 py-2 rounded-lg font-bold text-sm md:text-base text-center">
                    Aguardando Retirada
                  </div>
                )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {orders.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <p className="text-2xl">Nenhum pedido no momento</p>
            <p className="mt-2">Aguardando novos pedidos...</p>
          </div>
        )}
        </div>
      </div>
    </AuthGuard>
  );
}

