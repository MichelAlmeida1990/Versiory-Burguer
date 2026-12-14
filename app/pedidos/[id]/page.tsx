"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/header";
import { useParams, useRouter } from "next/navigation";
import { formatCurrency, formatDate, formatTime, getTimeAgo } from "@/lib/utils";
import { Clock, CheckCircle, XCircle, Package, ShoppingBag } from "lucide-react";
import { OrderConfetti } from "@/components/effects/order-confetti";
import { getOrderToken } from "@/lib/order-tokens";

interface OrderStatusHistory {
  id: string;
  status: string;
  created_at: string;
}

interface Order {
  id: string;
  status: string;
  total: number;
  delivery_address?: string;
  payment_method: string;
  created_at: string;
  customer_name?: string;
  order_items: Array<{
    id: string;
    quantity: number;
    price: number;
    observations?: string;
    products: {
      name: string;
      image?: string;
    };
  }>;
  order_status_history?: OrderStatusHistory[];
}

const statusConfig = {
  pending: { label: "Aguardando Confirmação", color: "text-yellow-400", bgColor: "bg-yellow-500", icon: Clock },
  confirmed: { label: "Confirmado", color: "text-blue-400", bgColor: "bg-blue-500", icon: CheckCircle },
  preparing: { label: "Preparando", color: "text-orange-400", bgColor: "bg-orange-500", icon: Package },
  ready: { label: "Pronto", color: "text-green-400", bgColor: "bg-green-500", icon: CheckCircle },
  delivering: { label: "Saiu para Entrega", color: "text-purple-400", bgColor: "bg-purple-500", icon: Package },
  delivered: { label: "Entregue", color: "text-green-400", bgColor: "bg-green-600", icon: CheckCircle },
  cancelled: { label: "Cancelado", color: "text-red-400", bgColor: "bg-red-500", icon: XCircle },
};

export default function PedidoPage() {
  const params = useParams();
  const router = useRouter();
  const [justPlaced, setJustPlaced] = useState(false);
  useEffect(() => {
    setJustPlaced(new URLSearchParams(window.location.search).get("novo") === "1");
  }, []);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [showConfetti, setShowConfetti] = useState(false);

  useEffect(() => {
    loadOrder();
    // Atualizar a cada 5 segundos
    const interval = setInterval(loadOrder, 5000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  useEffect(() => {
    if (order?.status === 'delivered') {
      setShowConfetti(true);
    }
  }, [order?.status]);

  const loadOrder = async () => {
    try {
      const orderId = String(params.id);
      // O acompanhamento usa o token guardado no checkout (Etapa 1.1).
      // Sem ele, a API nova devolve 401; com token inválido, 404.
      // Na API antiga o parâmetro é ignorado, então o fluxo segue igual.
      const token = getOrderToken(orderId);
      const url = token
        ? `/api/orders?id=${encodeURIComponent(orderId)}&token=${encodeURIComponent(token)}`
        : `/api/orders?id=${encodeURIComponent(orderId)}`;
      const response = await fetch(url);
      if (!response.ok) {
        setOrder(null);
        return;
      }
      const data = await response.json();
      if (!data || typeof data !== "object" || data.error || !data.id) {
        setOrder(null);
        return;
      }
      setOrder(data);
    } catch (error) {
      console.error("Erro ao carregar pedido:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-black text-white">
        <Header />
        <div className="container mx-auto px-4 py-8" aria-busy="true" aria-label="Carregando pedido">
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="skeleton h-9 rounded w-2/3" />
            <div className="skeleton h-32 rounded-2xl w-full" />
            <div className="skeleton h-40 rounded-2xl w-full" />
            <div className="skeleton h-28 rounded-2xl w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-xl">Pedido não encontrado</div>
      </div>
    );
  }

  const status = statusConfig[order.status as keyof typeof statusConfig] || statusConfig.pending;
  const StatusIcon = status.icon;

  // Função para obter saudação baseada no horário
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return "Bom dia";
    if (hour >= 12 && hour < 18) return "Boa tarde";
    return "Boa noite";
  };

  // Função para extrair o primeiro nome
  const getFirstName = (fullName?: string) => {
    if (!fullName) return null;
    return fullName.split(" ")[0];
  };

  const firstName = getFirstName(order.customer_name);
  const greeting = getGreeting();

  return (
    <div className="min-h-screen relative overflow-hidden">
      {/* Animated gradient background */}
      <div className="fixed inset-0 bg-gradient-to-br from-yellow-600/20 via-orange-600/20 to-red-600/20 animate-gradient-shift" />
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(251,191,36,0.1),transparent_50%)]" />
      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" />

      {/* Confetti Effect */}
      {showConfetti && <OrderConfetti duration={8000} />}

      {/* Content */}
      <div className="relative z-10">
        <Header />
        <div className="container mx-auto px-4 py-4 md:py-8">
          <div className="max-w-3xl mx-auto">
            <h1 className="text-2xl md:text-4xl font-bold mb-4 md:mb-8 animate-fade-in">Acompanhamento do Pedido</h1>

            {justPlaced && order.status !== "cancelled" && (
              <div className="flex flex-col items-center text-center mb-6 animate-fade-in" role="status">
                <svg width="84" height="84" viewBox="0 0 84 84" fill="none" aria-hidden="true">
                  <circle className="check-circle" cx="42" cy="42" r="26" stroke="#22c55e" strokeWidth="4" strokeLinecap="round" transform="rotate(-90 42 42)" />
                  <path className="check-mark" d="M30 43 L39 52 L55 34" stroke="#22c55e" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <p className="text-xl font-bold text-green-400 mt-2">Pedido enviado!</p>
                <p className="text-gray-300 text-sm">A loja já recebeu. Acompanhe o andamento abaixo.</p>
              </div>
            )}

            {order.status !== "cancelled" && (() => {
              const steps = [
                { key: "received", label: "Recebido" },
                { key: "preparing", label: "Preparando" },
                { key: "delivering", label: "Saiu" },
                { key: "delivered", label: "Entregue" },
              ];
              const stepIndex =
                order.status === "delivered" ? 3
                : order.status === "delivering" ? 2
                : order.status === "preparing" || order.status === "ready" ? 1
                : 0;
              return (
                <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in" aria-label={`Etapa atual: ${steps[stepIndex].label}`}>
                  <div className="flex items-start">
                    {steps.map((step, i) => (
                      <div key={step.key} className="flex-1 flex flex-col items-center relative">
                        {i > 0 && (
                          <div className={`absolute top-4 right-1/2 w-full h-1 -translate-y-1/2 rounded ${i <= stepIndex ? "bg-red-500" : "bg-white/15"}`} aria-hidden="true" />
                        )}
                        <div className={`relative z-10 w-8 h-8 rounded-full grid place-items-center text-sm font-bold transition-colors duration-500 ${i < stepIndex ? "bg-red-500 text-white" : i === stepIndex ? "bg-red-600 text-white animate-stepper-pulse" : "bg-white/10 text-gray-400"}`}>
                          {i < stepIndex ? "✓" : i + 1}
                        </div>
                        <span className={`mt-2 text-xs md:text-sm text-center ${i <= stepIndex ? "text-white font-semibold" : "text-gray-400"}`}>
                          {step.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Mensagem de Boas-vindas */}
            {firstName && (
              <div className="glass glass-hover relative overflow-hidden rounded-2xl p-4 md:p-5 mb-4 md:mb-6 shadow-2xl animate-scale-in border-yellow-500/30">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-yellow-400 to-transparent animate-shimmer" />
                <div className="flex items-center gap-2 md:gap-3">
                  <span className="text-2xl md:text-3xl">👋</span>
                  <div>
                    <h2 className="text-lg md:text-xl font-bold text-yellow-400">
                      {greeting}, {firstName}!
                    </h2>
                    <p className="text-gray-300 text-sm md:text-base mt-1">
                      Obrigado pelo seu pedido! Acompanhe o status em tempo real abaixo.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Status */}
            <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in">
              <div className="flex items-center gap-3 md:gap-4 mb-3 md:mb-4">
                <div className="relative">
                  <div className="absolute inset-0 bg-yellow-400/20 blur-xl rounded-full" />
                  <StatusIcon className={`relative w-6 h-6 md:w-8 md:h-8 ${status.color} flex-shrink-0`} />
                </div>
                <div>
                  <h2 className="text-xl md:text-2xl font-bold">Pedido #{order.id.slice(0, 8)}</h2>
                  <p className={`text-base md:text-lg ${status.color}`}>{status.label}</p>
                </div>
              </div>
              <p className="text-gray-400 text-sm md:text-base mb-4">
                Realizado em {formatDate(order.created_at)}
              </p>
              <button
                onClick={() => router.push("/cardapio")}
                className="group relative overflow-hidden w-full sm:w-auto bg-gradient-to-r from-yellow-400 to-orange-500 hover:from-yellow-500 hover:to-orange-600 text-black font-bold py-3 px-6 rounded-xl shadow-lg hover:shadow-2xl hover:shadow-yellow-500/50 transform hover:scale-105 transition-all duration-300 flex items-center justify-center gap-2"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700" />
                <ShoppingBag className="relative w-5 h-5" />
                <span className="relative">Continuar Comprando</span>
              </button>
            </div>

            {/* Timeline de Status */}
            {order.order_status_history && order.order_status_history.length > 0 && (
              <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in">
                <h2 className="text-xl md:text-2xl font-bold mb-4 md:mb-6">Acompanhamento</h2>
                <div className="relative">
                  {/* Linha vertical com gradiente */}
                  <div className="absolute left-4 md:left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-yellow-500 via-orange-500 to-transparent"></div>

                  <div className="space-y-4 md:space-y-6">
                    {order.order_status_history.map((historyItem, index) => {
                      const historyStatus = statusConfig[historyItem.status as keyof typeof statusConfig] || statusConfig.pending;
                      const HistoryIcon = historyStatus.icon;
                      const isLast = index === order.order_status_history!.length - 1;

                      return (
                        <div key={historyItem.id} className="relative pl-12 md:pl-16">
                          {/* Ponto na timeline */}
                          <div className={`absolute left-2 md:left-4 top-2 w-4 h-4 md:w-6 md:h-6 rounded-full ${historyStatus.bgColor} border-4 border-black z-10 shadow-lg ${isLast ? 'animate-pulse ring-4 ring-yellow-400/50' : ''}`}></div>

                          {/* Card do status */}
                          <div className="glass glass-hover rounded-xl p-3 md:p-4">
                            <div className="flex items-start gap-3">
                              <HistoryIcon className={`w-5 h-5 md:w-6 md:h-6 ${historyStatus.color} flex-shrink-0 mt-0.5`} />
                              <div className="flex-1">
                                <p className={`font-semibold text-sm md:text-base ${historyStatus.color}`}>
                                  {historyStatus.label}
                                </p>
                                <p className="text-gray-400 text-xs md:text-sm mt-1">
                                  {formatDate(historyItem.created_at)} às {formatTime(historyItem.created_at)}
                                </p>
                                <p className="text-gray-500 text-xs mt-1">
                                  {getTimeAgo(historyItem.created_at)}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Itens */}
            <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in">
              <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-4">Itens do Pedido</h2>
              <div className="space-y-3 md:space-y-4">
                {order.order_items.map((item) => (
                  <div key={item.id} className="flex justify-between items-start gap-2">
                    <div className="flex-1">
                      <p className="font-medium text-sm md:text-base">
                        {item.quantity}x {item.products.name}
                      </p>
                      {item.observations && (
                        <p className="text-xs md:text-sm text-gray-400 italic mt-1">
                          Obs: {item.observations}
                        </p>
                      )}
                    </div>
                    <p className="text-red-400 font-bold text-sm md:text-base whitespace-nowrap">
                      {formatCurrency(item.price * item.quantity)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Informações */}
            <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in">
              <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-4">Informações</h2>
              <div className="space-y-3">
                {order.delivery_address && (
                  <div>
                    <p className="text-gray-400 text-xs md:text-sm">Endereço de Entrega</p>
                    <p className="font-medium text-sm md:text-base break-words">{order.delivery_address}</p>
                  </div>
                )}
                <div>
                  <p className="text-gray-400 text-xs md:text-sm">Forma de Pagamento</p>
                  <p className="font-medium capitalize text-sm md:text-base">
                    {order.payment_method === "pix"
                      ? "PIX"
                      : order.payment_method === "card"
                        ? "Cartão"
                        : "Dinheiro"}
                  </p>
                </div>
                <div>
                  <p className="text-gray-400 text-xs md:text-sm">Total</p>
                  <p className="text-xl md:text-2xl font-bold text-red-400">
                    {formatCurrency(order.total)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

