"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/header";
import { useParams, useRouter } from "next/navigation";
import { formatCurrency, formatDate, formatTime, getTimeAgo } from "@/lib/utils";
import { Clock, CheckCircle, XCircle, Package, ShoppingBag, Share2, MessageCircle, Star, Ticket, Copy } from "lucide-react";
import toast from "react-hot-toast";
import { etaLabel } from "@/lib/retention";
import { talkToStoreLink, trackingUrl } from "@/lib/whatsapp-notify";
import { saveLastOrder } from "@/lib/last-order";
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
  store_whatsapp?: string | null;
  eta_min_minutes?: number | null;
  eta_max_minutes?: number | null;
  review?: { rating: number; tags?: string[]; comment?: string | null } | null;
  repurchase_coupon?: {
    code: string;
    discountType: "percent" | "fixed";
    discountValue: number;
    expiresAt: string | null;
  } | null;
  customer_phone?: string | null;
  access_token?: string;
  source_channel?: string;
  payment_status?: string;
  payment?: {
    status: string;
    amount_cents: number;
    qr_code: string | null;
    qr_code_base64: string | null;
    expires_at: string | null;
    paid_at: string | null;
  } | null;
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
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewTags, setReviewTags] = useState<string[]>([]);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSending, setReviewSending] = useState(false);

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
      const urlToken = new URLSearchParams(window.location.search).get("token");
      const token = urlToken || getOrderToken(orderId);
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
      try {
        saveLastOrder({
          orderId: data.id,
          token: token || data.access_token || null,
          phone: data.customer_phone || null,
          total: typeof data.total === "number" ? data.total : null,
          savedAt: Date.now(),
          items: (data.order_items || []).map((i: any) => ({
            product_id: i.product_id,
            name: i.products?.name || "Item",
            quantity: i.quantity,
            options: (i.order_item_options || []).map((o: any) => ({
              option_id: o.option_id,
              option_value_id: o.option_value_id,
            })),
          })).filter((i: any) => i.product_id),
        });
      } catch {}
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
  const eta = etaLabel(order.eta_min_minutes, order.eta_max_minutes);
  const storeWhatsApp = talkToStoreLink({
    storePhone: order.store_whatsapp,
    orderId: order.id,
    status: order.status,
  });

  const shareOrder = async () => {
    const token =
      new URLSearchParams(window.location.search).get("token") ||
      getOrderToken(order.id) ||
      order.access_token ||
      null;
    const url = trackingUrl(window.location.origin, order.id, token);
    try {
      if (navigator.share) {
        await navigator.share({ title: "Acompanhar pedido", url });
        return;
      }
      throw new Error("sem share");
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Link de acompanhamento copiado!");
      } catch {
        toast.error("Não foi possível copiar o link");
      }
    }
  };

  const submitReview = async () => {
    if (reviewRating < 1) {
      toast.error("Escolha de 1 a 5 estrelas");
      return;
    }
    setReviewSending(true);
    try {
      const token =
        new URLSearchParams(window.location.search).get("token") ||
        getOrderToken(order.id) ||
        order.access_token;
      const res = await fetch(`/api/orders/${order.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          rating: reviewRating,
          tags: reviewTags,
          comment: reviewComment || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Erro ao avaliar");
      toast.success("Obrigado pela avaliação!");
      setOrder({ ...order, review: data.review });
    } catch (e: any) {
      toast.error(e.message || "Erro ao avaliar");
    } finally {
      setReviewSending(false);
    }
  };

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
                <p className="text-xl font-bold text-green-400 mt-2">
                  {order.payment_status === "pending" ? "Falta pagar o Pix" : "Pedido enviado!"}
                </p>
                <p className="text-gray-300 text-sm">
                  {order.payment_status === "pending"
                    ? "A loja prepara depois da confirmação do pagamento."
                    : "A loja já recebeu. Acompanhe o andamento abaixo."}
                </p>
              </div>
            )}


            {order.payment_method === "pix" && (
              <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in border-green-500/40" role="status">
                {order.payment_status === "paid" ? (
                  <>
                    <h2 className="text-xl font-bold text-green-400">Pix confirmado</h2>
                    <p className="text-gray-300 text-sm mt-1">Pagamento recebido. A loja já pode preparar seu pedido.</p>
                  </>
                ) : order.payment_status === "pending" && order.payment?.qr_code ? (
                  <div className="flex flex-col sm:flex-row gap-5 items-center">
                    {order.payment.qr_code_base64 && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`data:image/png;base64,${order.payment.qr_code_base64}`}
                        alt="QR Code Pix"
                        className="w-52 h-52 bg-white rounded-xl p-2"
                      />
                    )}
                    <div className="flex-1 w-full">
                      <h2 className="text-xl font-bold">Pague {formatCurrency(order.total)} no Pix</h2>
                      <p className="text-gray-300 text-sm mt-1">
                        Aponte a câmera do banco ou copie o código. Esta tela confirma sozinha.
                        {order.payment.expires_at ? ` Válido até ${formatTime(order.payment.expires_at)}.` : ""}
                      </p>
                      <button
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(order.payment!.qr_code!);
                            toast.success("Código Pix copiado!");
                          } catch { toast.error("Não foi possível copiar o código Pix"); }
                        }}
                        className="mt-4 inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold"
                      >
                        <Copy className="w-4 h-4" /> Copiar código Pix
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <h2 className="text-xl font-bold text-red-400">Pix expirado ou cancelado</h2>
                    <p className="text-gray-300 text-sm mt-1">Este pedido não foi para a cozinha. Faça um novo pedido para gerar outro Pix.</p>
                  </>
                )}
              </div>
            )}

            {order.status !== "cancelled" && order.payment_status !== "pending" && (() => {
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
              <div className="flex flex-wrap gap-2 mt-3">
                <button
                  onClick={shareOrder}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold transition"
                >
                  <Share2 className="w-4 h-4" /> Compartilhar acompanhamento
                </button>
                {storeWhatsApp && (
                  <a
                    href={storeWhatsApp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold transition"
                  >
                    <MessageCircle className="w-4 h-4" /> Falar com a loja no WhatsApp
                  </a>
                )}
              </div>
              {eta && order.status !== "delivered" && order.status !== "cancelled" && (
                <p className="text-gray-300 text-sm mt-3">
                  Tempo estimado da loja: <strong className="text-white">{eta}</strong>
                </p>
              )}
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

            {order.status === "delivered" && order.repurchase_coupon && (
              <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in border-green-500/40">
                <h2 className="text-xl font-bold mb-2 flex items-center gap-2">
                  <Ticket className="w-5 h-5 text-green-400" /> Cupom para a próxima
                </h2>
                <p className="text-gray-300 text-sm mb-3">
                  {order.repurchase_coupon.discountType === "percent"
                    ? `${order.repurchase_coupon.discountValue}% de desconto`
                    : `${formatCurrency(order.repurchase_coupon.discountValue)} de desconto`}
                  {" "}no seu próximo pedido, só para o seu telefone
                  {order.repurchase_coupon.expiresAt
                    ? `, válido até ${formatDate(order.repurchase_coupon.expiresAt)}`
                    : ""}.
                </p>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(order.repurchase_coupon!.code);
                      toast.success("Cupom copiado!");
                    } catch { toast.error("Não foi possível copiar"); }
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-dashed border-green-400 text-green-300 font-mono font-bold"
                >
                  {order.repurchase_coupon.code} <Copy className="w-4 h-4" />
                </button>
              </div>
            )}

            {order.status === "delivered" && (
              <div className="glass glass-hover rounded-2xl p-4 md:p-6 mb-4 md:mb-6 shadow-2xl animate-scale-in">
                <h2 className="text-xl font-bold mb-3">Como foi seu pedido?</h2>
                {order.review ? (
                  <div>
                    <div className="flex gap-1" aria-label={`Nota ${order.review.rating} de 5`}>
                      {[1,2,3,4,5].map((n) => (
                        <Star key={n} className={`w-6 h-6 ${n <= order.review!.rating ? "text-yellow-400 fill-yellow-400" : "text-gray-600"}`} />
                      ))}
                    </div>
                    <p className="text-gray-300 text-sm mt-2">Obrigado pela avaliação!</p>
                    {order.review.comment && (
                      <p className="text-gray-400 text-sm italic mt-1">“{order.review.comment}”</p>
                    )}
                  </div>
                ) : (
                  <div>
                    <div className="flex gap-1 mb-3" role="radiogroup" aria-label="Nota do pedido">
                      {[1,2,3,4,5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          role="radio"
                          aria-checked={reviewRating === n}
                          aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
                          onClick={() => setReviewRating(n)}
                          className="min-w-[44px] min-h-[44px] grid place-items-center"
                        >
                          <Star className={`w-8 h-8 ${n <= reviewRating ? "text-yellow-400 fill-yellow-400" : "text-gray-500"}`} />
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {[
                        ["comida-boa", "Comida boa"],
                        ["rapido", "Rápido"],
                        ["bem-embalado", "Bem embalado"],
                        ["atendimento", "Atendimento"],
                        ["preco-justo", "Preço justo"],
                        ["demorou", "Demorou"],
                        ["veio-frio", "Veio frio"],
                        ["faltou-item", "Faltou item"],
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            setReviewTags((prev) =>
                              prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
                            )
                          }
                          className={`min-h-[44px] px-3 rounded-full text-sm font-medium transition ${reviewTags.includes(id) ? "bg-yellow-400 text-black" : "bg-white/10 text-gray-200 hover:bg-white/20"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Comentário (opcional)"
                      maxLength={500}
                      className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-white placeholder:text-gray-400 mb-3"
                      rows={2}
                    />
                    <button
                      onClick={submitReview}
                      disabled={reviewSending || reviewRating < 1}
                      className="min-h-[44px] px-5 rounded-xl bg-yellow-400 hover:bg-yellow-500 disabled:opacity-50 text-black font-bold transition"
                    >
                      {reviewSending ? "Enviando..." : "Enviar avaliação"}
                    </button>
                  </div>
                )}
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

