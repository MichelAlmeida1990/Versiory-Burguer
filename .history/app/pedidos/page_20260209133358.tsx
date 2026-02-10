"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/header";
import { formatCurrency, formatDate } from "@/lib/utils";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

interface Order {
  id: string;
  status: string;
  total: number;
  created_at: string;
}

export default function PedidosPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchEmail, setSearchEmail] = useState("");
  const [showSearch, setShowSearch] = useState(false);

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
        .select("*");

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
    <div className="min-h-screen bg-black text-white">
      <Header />
      <div className="container mx-auto px-4 py-4 md:py-8">
        <h1 className="text-2xl md:text-4xl font-bold mb-4 md:mb-8">Meus Pedidos</h1>

        {orders.length === 0 ? (
          <div className="text-center py-12 md:py-16">
            {showSearch || !loading ? (
              <>
                <p className="text-xl md:text-2xl text-gray-400 mb-6">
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
                      className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 focus:outline-none focus:border-primary-yellow text-white"
                    />
                    <button
                      onClick={handleSearchByEmail}
                      className="bg-primary-yellow text-black px-6 py-3 rounded-lg font-bold hover:bg-opacity-90 transition"
                    >
                      Buscar
                    </button>
                  </div>
                </div>
                <Link
                  href="/#cardapio"
                  className="inline-block bg-primary-yellow text-black px-6 md:px-8 py-3 md:py-4 rounded-lg text-lg md:text-xl font-bold hover:bg-opacity-90 transition"
                >
                  Ver Cardápio
                </Link>
              </>
            ) : (
              <p className="text-xl md:text-2xl text-gray-400">Carregando...</p>
            )}
          </div>
        ) : (
          <div className="space-y-3 md:space-y-4">
            {orders.map((order) => (
              <Link
                key={order.id}
                href={`/pedidos/${order.id}`}
                className="block bg-gray-900 rounded-lg p-4 md:p-6 hover:bg-gray-800 transition"
              >
                <div className="flex flex-col sm:flex-row justify-between items-start gap-3">
                  <div className="flex-1">
                    <h2 className="text-lg md:text-xl font-bold mb-1 md:mb-2">
                      Pedido #{order.id.slice(0, 8)}
                    </h2>
                    <p className="text-gray-400 text-xs md:text-sm">
                      {formatDate(order.created_at)}
                    </p>
                    <p className={`mt-1 md:mt-2 font-medium text-sm md:text-base ${getStatusColor(order.status)}`}>
                      {getStatusLabel(order.status)}
                    </p>
                  </div>
                  <div className="w-full sm:w-auto text-left sm:text-right">
                    <p className="text-xl md:text-2xl font-bold text-primary-yellow">
                      {formatCurrency(order.total)}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


