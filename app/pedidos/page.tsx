"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/layout/header";
import { formatCurrency, formatDate } from "@/lib/utils";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useCustomerAuth } from "@/contexts/customer-auth-context";
import { getStoredOrderTokens } from "@/lib/order-tokens";

interface Order {
  id: string;
  status: string;
  total: number;
  created_at: string;
  order_items?: Array<{
    quantity: number;
    products: {
      name: string;
    };
  }>;
}

export default function PedidosPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useCustomerAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  // "token": lista carregada via API com os tokens guardados;
  // "email": fallback do fluxo antigo (query direta por e-mail).
  const [trackingMode, setTrackingMode] = useState<"token" | "email" | null>(null);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.push("/login");
      return;
    }

    const userEmail = user?.email ?? null;
    loadOrders(userEmail);
    // Atualização periódica via API: o Realtime por e-mail não funciona
    // mais depois do RLS (a chave anon não lê pedidos), então a lista é
    // recarregada por polling — mesmo padrão da página de detalhe.
    const interval = setInterval(() => {
      loadOrders(user?.email ?? null);
    }, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user, router]);

  // Agora aceita email autenticado opcionalmente (preferência)
  const loadOrders = async (userEmail?: string | null) => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      if (typeof window === 'undefined') {
        setLoading(false);
        return;
      }

      // Safety timeout to avoid infinite loading if the request hangs.
      timeoutId = setTimeout(() => {
        console.error("Timeout ao carregar pedidos");
        setLoading(false);
      }, 8000);

      // Caminho 1 — token por pedido (Etapa 1.1): busca cada pedido
      // guardado neste aparelho via API, com o token. É o único que
      // funciona depois que o RLS for aplicado.
      const storedTokens = getStoredOrderTokens();
      if (storedTokens.length > 0) {
        setTrackingMode("token");
        const results = await Promise.all(
          storedTokens.map(async ({ id, token }) => {
            try {
              const response = await fetch(
                `/api/orders?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`
              );
              if (!response.ok) return null;
              const data = await response.json();
              if (!data || typeof data !== "object" || data.error || !data.id) return null;
              return data as Order;
            } catch {
              return null;
            }
          })
        );
        const loaded = results
          .filter((order): order is Order => order !== null)
          .sort(
            (a, b) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        setOrders(loaded);
        return;
      }

      // Caminho 2 — fallback por e-mail (fluxo antigo): só funciona
      // enquanto o RLS não estiver aplicado; depois dele, a query
      // direta retorna vazio e a lista passa a mostrar só os pedidos
      // com token guardado neste aparelho.
      setTrackingMode("email");
      const lastOrderEmail = userEmail ?? null;

      if (!lastOrderEmail) {
        setOrders([]);
        setLoading(false);
        return;
      }

      // Filtrar pedidos usando email (prioritário) ou nome+telefone como fallback
      let query = supabase
        .from("orders")
        .select(`
          *,
          order_items (
            quantity,
            products (name)
          )
        `);

      // Prioridade: filtrar por email (mais preciso)
      query = query.eq("customer_email", lastOrderEmail);

      const { data, error } = await query
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;
      if (data) {
        // Filtro adicional de segurança: garantir que o email corresponde (se disponível)
        const filteredData = lastOrderEmail
          ? data.filter(order => order.customer_email === lastOrderEmail)
          : data;
        setOrders(filteredData);
      }
    } catch (error) {
      console.error("Erro ao carregar pedidos:", error);
      setOrders([]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: "text-yellow-400",
      confirmed: "text-blue-400",
      preparing: "text-orange-400",
      ready: "text-green-400",
      delivering: "text-purple-400",
      delivered: "text-green-400",
      cancelled: "text-red-400",
    };
    return colors[status] || "text-gray-400";
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      pending: "Aguardando",
      confirmed: "Confirmado",
      preparing: "Preparando",
      ready: "Pronto",
      delivering: "Saiu para Entrega",
      delivered: "Entregue",
      cancelled: "Cancelado",
    };
    return labels[status] || status;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-xl">Carregando pedidos...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative overflow-hidden">
      {/* Animated gradient background */}
      <div className="fixed inset-0 bg-gradient-to-br from-yellow-600/20 via-orange-600/20 to-red-600/20 animate-gradient-shift" />
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(251,191,36,0.1),transparent_50%)]" />
      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" />

      {/* Content */}
      <div className="relative z-10">
        <Header />
        <div className="container mx-auto px-4 py-4 md:py-8">
          <h1 className="text-2xl md:text-4xl font-bold mb-4 md:mb-8 animate-fade-in">Meus Pedidos</h1>

          {orders.length === 0 ? (
            <div className="text-center py-12 md:py-16 glass rounded-2xl animate-scale-in">
              <p className="text-xl md:text-2xl text-gray-300 mb-6">
                Nenhum pedido encontrado
              </p>
              <Link
                href="/#cardapio"
                className="inline-block bg-gradient-to-r from-yellow-400 to-orange-500 text-black px-6 md:px-8 py-3 md:py-4 rounded-xl text-lg md:text-xl font-bold hover:shadow-lg hover:shadow-yellow-500/20 transition-all transform hover:scale-105"
              >
                Ver Cardápio
              </Link>
              {trackingMode === "email" && (
                <p className="text-sm text-gray-500 mt-6 max-w-md mx-auto">
                  A partir da nova versão, os pedidos feitos neste aparelho são
                  acompanhados pelo código do pedido — os anteriores continuam
                  aparecendo aqui pelo e-mail.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3 md:space-y-4">
              {orders.map((order, index) => (
                <Link
                  key={order.id}
                  href={`/pedidos/${order.id}`}
                  className="block glass glass-hover rounded-2xl p-4 md:p-6 transition-all duration-300 transform hover:scale-[1.01] animate-fade-in-up"
                  style={{ animationDelay: `${index * 100}ms` }}
                >
                  <div className="flex flex-col sm:flex-row justify-between items-start gap-3">
                    <div className="flex-1">
                      <h2 className="text-lg md:text-xl font-bold mb-1 md:mb-2 text-white">
                        Pedido #{order.id.slice(0, 8)}
                      </h2>
                      <p className="text-gray-400 text-xs md:text-sm mb-2">
                        {formatDate(order.created_at)}
                      </p>
                      <span className={`inline-block px-3 py-1 rounded-full text-sm font-bold bg-white/5 border border-white/10 ${getStatusColor(order.status)}`}>
                        {getStatusLabel(order.status)}
                      </span>
                    </div>
                    <div className="w-full sm:w-auto text-left sm:text-right">
                      <p className="text-xl md:text-2xl font-bold text-yellow-400">
                        {formatCurrency(order.total)}
                      </p>
                    </div>
                  </div>

                  {/* Itens do Pedido */}
                  {order.order_items && order.order_items.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-white/10">
                      <div className="flex flex-wrap gap-2">
                        {order.order_items.slice(0, 5).map((item, index) => (
                          item.products ? (
                            <span key={index} className="text-xs bg-white/5 border border-white/10 px-2 py-1 rounded text-gray-300">
                              {item.quantity}x {item.products.name}
                            </span>
                          ) : (
                            <span key={index} className="text-xs bg-white/5 border border-white/10 px-2 py-1 rounded text-gray-500">
                              {item.quantity}x Produto removido
                            </span>
                          )
                        ))}
                        {order.order_items.length > 5 && (
                          <span className="text-xs text-gray-500 flex items-center">
                            +{order.order_items.length - 5} itens
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


