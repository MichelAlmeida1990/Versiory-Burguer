"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDate } from "@/lib/utils";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { Package, CheckCircle, Clock, User } from "lucide-react";
import toast from "react-hot-toast";
import { MenuNavegacao } from "@/components/navigation/menu-navegacao";
import { AuthGuard } from "@/components/admin/auth-guard";
import { getAdminAuthHeaders } from "@/lib/auth-fetch";
import { WhatsAppStatusButton } from "@/components/admin/whatsapp-status-button";

interface Pedido {
  id: string;
  status: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  access_token?: string | null;
  delivery_address?: string;
  delivery_type: string;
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

export default function EntregasPage() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [somAtivado, setSomAtivado] = useState(true);

  const tocarSomNotificacao = useCallback(() => {
    const audio = new Audio("/sounds/notification.mp3");
    audio.play().catch(() => {
      // Ignorar erro se nao houver arquivo de som
    });
  }, []);

  const carregarPedidos = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setPedidos([]);
        return;
      }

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
        .in("status", ["ready", "delivering"])
        .order("created_at", { ascending: true });

      if (error) throw error;

      // Tocar som se houver novo pedido pronto
      if (data && data.length > pedidos.length && somAtivado) {
        tocarSomNotificacao();
      }

      if (data) setPedidos(data.filter((o: any) => !(o.payment_method === "pix" && o.payment_status === "pending")));
    } catch (error) {
      console.error("Erro ao carregar pedidos:", error);
      toast.error("Erro ao carregar pedidos de entrega");
    }
  }, [pedidos.length, somAtivado, tocarSomNotificacao]);

  useEffect(() => {
    carregarPedidos();
    // Atualizar a cada 5 segundos
    const intervalo = setInterval(carregarPedidos, 5000);
    return () => clearInterval(intervalo);
  }, [carregarPedidos]);

  const atualizarStatus = async (pedidoId: string, novoStatus: string) => {
    try {
      const response = await fetch(`/api/orders/${pedidoId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(await getAdminAuthHeaders()),
        },
        body: JSON.stringify({ status: novoStatus }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Erro ao atualizar status");
      }

      toast.success("Status atualizado!");
      carregarPedidos();
    } catch (error: any) {
      console.error("Erro ao atualizar status:", error);
      toast.error(error.message || "Erro ao atualizar status");
    }
  };

  const getCorStatus = (status: string) => {
    switch (status) {
      case "ready":
        return "border-green-500 bg-green-500/10";
      case "delivering":
        return "border-purple-500 bg-purple-500/10";
      default:
        return "border-gray-700 bg-gray-900";
    }
  };

  const getTextoStatus = (status: string) => {
    switch (status) {
      case "ready":
        return "Pronto para Retirada";
      case "delivering":
        return "Saiu para Entrega";
      default:
        return status;
    }
  };

  return (
    <AuthGuard>
      <div className="min-h-screen bg-black text-white">
        <MenuNavegacao />
        <div className="max-w-7xl mx-auto p-3 md:p-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 md:mb-8">
            <h1 className="text-2xl md:text-4xl font-bold">Entregas - Pedidos</h1>
            <label className="flex items-center gap-2 cursor-pointer text-sm md:text-base">
              <input
                type="checkbox"
                checked={somAtivado}
                onChange={(e) => setSomAtivado(e.target.checked)}
                className="w-4 h-4 md:w-5 md:h-5"
              />
              <span>Som de Notificação</span>
            </label>
          </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
          {pedidos.map((pedido) => (
            <div
              key={pedido.id}
              className={`rounded-lg p-4 md:p-6 border-2 ${getCorStatus(pedido.status)}`}
            >
              {/* Cabeçalho do Pedido */}
              <div className="flex justify-between items-start mb-3 md:mb-4">
                <div className="flex-1">
                  <h2 className="text-xl md:text-2xl font-bold">
                    Pedido #{pedido.id.slice(0, 8)}
                  </h2>
                  <p className="text-gray-400 text-xs md:text-sm">
                    {formatDate(pedido.created_at)}
                  </p>
                  <p className="text-gray-300 mt-1 md:mt-2 text-sm md:text-base">{pedido.customer_name}</p>
                  {pedido.customer_phone && (
                    <p className="text-gray-400 text-xs md:text-sm mt-1">
                      📱 {pedido.customer_phone}
                    </p>
                  )}
                  {pedido.delivery_address && (
                    <p className="text-gray-400 text-xs md:text-sm mt-1">
                      📍 {pedido.delivery_address}
                    </p>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                      pedido.status === "ready" ? "bg-green-600" : "bg-purple-600"
                    }`}>
                      {getTextoStatus(pedido.status)}
                    </span>
                    <span className="text-xs text-gray-500">
                      {pedido.delivery_type === "delivery" ? "🛵 Delivery" : "🍽️ Mesa"}
                    </span>
                  </div>
                </div>
                {pedido.status === "ready" && (
                  <Package className="w-6 h-6 md:w-8 md:h-8 text-green-500 animate-pulse flex-shrink-0 ml-2" />
                )}
                {pedido.status === "delivering" && (
                  <Package className="w-6 h-6 md:w-8 md:h-8 text-purple-500 animate-spin flex-shrink-0 ml-2" />
                )}
              </div>

              {/* Itens do Pedido */}
              <div className="space-y-3 mb-4 md:mb-6">
                {pedido.order_items.map((item) => (
                  <div key={item.id} className="bg-gray-800 rounded-lg p-3 md:p-4 border border-gray-700">
                    {/* Cabeçalho do item */}
                    <div className="flex items-start gap-3 mb-2">
                      <span className="bg-red-600 text-white px-2 py-1 rounded-full text-xs font-bold min-w-[30px] text-center">
                        {item.quantity}x
                      </span>
                      <div className="flex-1">
                        <p className="font-semibold text-white text-sm">{item.products.name}</p>
                        {item.products.description && (
                          <p className="text-gray-400 text-xs italic mt-1 leading-relaxed">
                            {item.products.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Adicionais/Opções */}
                    {item.order_item_options && item.order_item_options.length > 0 && (
                      <div className="bg-black/30 rounded-lg p-2 mb-2 border border-gray-600">
                        <p className="text-xs font-semibold text-yellow-400 mb-1 uppercase tracking-wide">
                          Adicionais:
                        </p>
                        <div className="space-y-1">
                          {item.order_item_options.map((option) => (
                            <div key={option.id} className="flex items-center gap-2 text-xs">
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
                      <div className="bg-yellow-900/30 border-l-4 border-yellow-500 px-3 py-2 rounded mt-2">
                        <p className="text-xs text-yellow-300 font-medium">
                          📝 Obs: {item.observations}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Botões de Ação */}
              <div className="flex flex-col gap-2">
                <WhatsAppStatusButton order={pedido} className="w-full" />
                <div className="flex gap-2">
                {pedido.status === "ready" && (
                  <button
                    onClick={() => atualizarStatus(pedido.id, "delivering")}
                    className="flex-1 bg-purple-600 hover:bg-purple-700 px-3 md:px-4 py-2 rounded-lg font-bold transition flex items-center justify-center gap-2 text-sm md:text-base"
                  >
                    <Package className="w-4 h-4 md:w-5 md:h-5" />
                    Iniciar Entrega
                  </button>
                )}
                {pedido.status === "delivering" && (
                  <button
                    onClick={() => atualizarStatus(pedido.id, "delivered")}
                    className="flex-1 bg-green-600 hover:bg-green-700 px-3 md:px-4 py-2 rounded-lg font-bold transition flex items-center justify-center gap-2 text-sm md:text-base"
                  >
                    <CheckCircle className="w-4 h-4 md:w-5 md:h-5" />
                    Finalizar Entrega
                  </button>
                )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {pedidos.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <Package className="w-16 h-16 mx-auto mb-4" />
            <p className="text-2xl">Nenhuma entrega no momento</p>
            <p className="mt-2">Aguardando pedidos prontos...</p>
          </div>
        )}
        </div>
      </div>
    </AuthGuard>
  );
}
