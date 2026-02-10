"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/layout/header";
import { formatCurrency, formatDate } from "@/lib/utils";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useCustomerAuth } from "@/contexts/customer-auth-context";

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

  useEffect(() => {
    // Inicializar: preferir usuário autenticado; cair para localStorage se não houver
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const userEmail = user?.email ?? null;

      if (userEmail) {
        console.log("🔧 Cliente: Usuário autenticado, usando email:", userEmail);
        setSearchEmail(userEmail);
      } else {
        console.log("🔧 Cliente: Nenhum usuário autenticado, usando localStorage se existir");
      }

      await loadOrders(userEmail);

      // Configurar realtime tomando como base o email do usuário (se autenticado)
      const setupRealtime = (clientEmail?: string) => {
        const lastOrderEmail = clientEmail ?? localStorage.getItem('lastOrderEmail');
        console.log("🔧 Cliente: Configurando realtime", { lastOrderEmail, clientEmail });

        const channel = supabase
          .channel("customer_orders_changes")
          .on(
            "postgres_changes" as any,
            {
              event: "UPDATE",
              schema: "public",
              table: "orders"
            },
            (payload) => {
              console.log("🔄 Cliente: Mudança detectada:", payload);

              // Verificar se é um pedido deste cliente (usar email autenticado quando disponível)
              const emailToCheck = clientEmail ?? lastOrderEmail;

              if (payload.new && emailToCheck) {
                console.log("🔍 Cliente: Verificando se é pedido do cliente", {
                  payloadEmail: payload.new.customer_email,
                  emailToCheck
                });

                if (payload.new.customer_email === emailToCheck) {
                  console.log("✅ Cliente: É pedido do cliente, recarregando...");
                  loadOrders(clientEmail);
                } else {
                  console.log("⏭️ Cliente: Não é pedido do cliente, ignorando");
                }
              } else {
                console.log("🔄 Cliente: Recarregando todos os pedidos (fallback)");
                loadOrders(clientEmail);
              }
            }
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              console.log("✅ Cliente: Realtime conectado");
            } else if (status === 'CHANNEL_ERROR') {
              console.error("❌ Cliente: Erro no realtime");
            }
          });

        return () => {
          console.log("🔧 Cliente: Removendo canal realtime");
          supabase.removeChannel(channel);
        };
      };

      const cleanup = setupRealtime(userEmail ?? undefined);

      // Retornar função de limpeza para useEffect
      return cleanup;
    };

    let cleanupFn: void | (() => void);
    (async () => { cleanupFn = await init(); })();

    return () => {
      if (typeof cleanupFn === 'function') cleanupFn();
    };
  }, []);

  // Agora aceita email autenticado opcionalmente (preferência) — fallback para localStorage quando não houver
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
        setShowSearch(true);
      }, 8000);

      // Prioridade: email do usuário autenticado
      let lastOrderEmail = userEmail ?? null;
      const lastOrderName = localStorage.getItem('lastOrderName');
      const lastOrderPhone = localStorage.getItem('lastOrderPhone');

      if (!lastOrderEmail) {
        // Se não tiver email autenticado, tentar localStorage (fluxo antigo)
        lastOrderEmail = localStorage.getItem('lastOrderEmail');
      }

      console.log("🔍 Cliente: Carregando pedidos usando:", { lastOrderEmail, lastOrderName, lastOrderPhone });

      // Se não houver informações salvas e usuário não autenticado, permitir busca manual
      if (!lastOrderEmail && !lastOrderName && !lastOrderPhone) {
        setOrders([]);
        setLoading(false);
        setShowSearch(true); // Mostrar campo de busca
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

      if (lastOrderEmail) {
        // Prioridade: filtrar por email (mais preciso)
        query = query.eq("customer_email", lastOrderEmail);
        // Não mostrar o campo de busca quando o usuário estiver autenticado
        setShowSearch(false);
      } else if (lastOrderName && lastOrderPhone) {
        // Fallback: filtrar por nome E telefone (caso email não esteja disponível)
        query = query.eq("customer_name", lastOrderName)
          .eq("customer_phone", lastOrderPhone);
        setShowSearch(false);
      } else {
        // Se não tiver informações suficientes, não mostrar pedidos
        setOrders([]);
        setLoading(false);
        return;
      }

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
      setShowSearch(true);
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

  const handleSearchByEmail = async () => {
    if (!searchEmail || !searchEmail.trim()) {
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("customer_email", searchEmail.trim())
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;
      if (data) {
        setOrders(data);
        // Salvar email pesquisado no localStorage
        localStorage.setItem('lastOrderEmail', searchEmail.trim());
      }
    } catch (error) {
      console.error("Erro ao buscar pedidos:", error);
    } finally {
      setLoading(false);
    }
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
              {showSearch || !loading ? (
                <>
                  <p className="text-xl md:text-2xl text-gray-300 mb-6">
                    {showSearch ? "Informe seu email para buscar seus pedidos" : "Nenhum pedido encontrado"}
                  </p>
                  <div className="max-w-md mx-auto mb-6">
                    <div className="flex gap-2">
                      <input
                        type="email"
                        value={searchEmail}
                        onChange={(e) => setSearchEmail(e.target.value)}
                        onKeyPress={(e) => e.key === 'Enter' && handleSearchByEmail()}
                        placeholder="seu@email.com"
                        className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-yellow-400 text-white placeholder-gray-500 backdrop-blur-sm transition-all"
                      />
                      <button
                        onClick={handleSearchByEmail}
                        className="bg-gradient-to-r from-yellow-400 to-orange-500 text-black px-6 py-3 rounded-xl font-bold hover:shadow-lg hover:shadow-yellow-500/20 transition-all transform hover:scale-105"
                      >
                        Buscar
                      </button>
                    </div>
                  </div>
                  <Link
                    href="/#cardapio"
                    className="inline-block bg-gradient-to-r from-yellow-400 to-orange-500 text-black px-6 md:px-8 py-3 md:py-4 rounded-xl text-lg md:text-xl font-bold hover:shadow-lg hover:shadow-yellow-500/20 transition-all transform hover:scale-105"
                  >
                    Ver Cardápio
                  </Link>
                </>
              ) : (
                <div className="flex flex-col items-center">
                  <div className="w-12 h-12 border-4 border-yellow-400 border-t-transparent rounded-full animate-spin mb-4"></div>
                  <p className="text-xl md:text-2xl text-gray-400">Carregando...</p>
                </div>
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


