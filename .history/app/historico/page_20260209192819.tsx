"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDate, formatCurrency } from "@/lib/utils";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { CheckCircle, XCircle, Clock, Package, Search, Filter } from "lucide-react";
import toast from "react-hot-toast";
import { MenuNavegacao } from "@/components/navigation/menu-navegacao";
import { AuthGuard } from "@/components/admin/auth-guard";

interface Pedido {
  id: string;
  status: string;
  created_at: string;
  customer_name: string;
  customer_phone?: string;
  total: number;
  delivery_type: string;
  delivery_address?: string;
  payment_method: string;
  order_items: Array<{
    quantity: number;
    products: {
      name: string;
    };
  }>;
}

export default function HistoricoPage() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [filtroData, setFiltroData] = useState("hoje");

  const carregarPedidos = useCallback(async () => {
    setCarregando(true);
    try {
      // 🔒 SEGURANÇA: Obter admin autenticado
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;

      if (!userId) {
        console.warn("⚠️ Histórico: Admin não autenticado");
        toast.error("Você precisa estar logado para ver o histórico");
        setPedidos([]);
        setCarregando(false);
        return;
      }

      let query = supabase
        .from("orders")
        .select(`
          *,
          order_items (
            quantity,
            products (name)
          )
        `)
        .eq("user_id", userId) // 🔒 FILTRO DE SEGURANÇA
        .in("status", ["delivered", "cancelled"])
        .order("created_at", { ascending: false });

      // Filtro por data
      const agora = new Date();
      const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
      const ontem = new Date(hoje);
      ontem.setDate(ontem.getDate() - 1);
      const semana = new Date(hoje);
      semana.setDate(semana.getDate() - 7);
      const mes = new Date(hoje);
      mes.setMonth(mes.getMonth() - 1);

      switch (filtroData) {
        case "hoje":
          query = query.gte("created_at", hoje.toISOString());
          break;
        case "ontem":
          query = query.gte("created_at", ontem.toISOString()).lt("created_at", hoje.toISOString());
          break;
        case "semana":
          query = query.gte("created_at", semana.toISOString());
          break;
        case "mes":
          query = query.gte("created_at", mes.toISOString());
          break;
      }

      const { data, error } = await query;

      if (error) throw error;
      setPedidos(data || []);
    } catch (error: any) {
      console.error("Erro ao carregar histórico:", error);
      toast.error("Erro ao carregar histórico de pedidos");
    } finally {
      setCarregando(false);
    }
  }, [filtroData]);

  useEffect(() => {
    carregarPedidos();
  }, [carregarPedidos]);

  const getCorStatus = (status: string) => {
    switch (status) {
      case "delivered":
        return "text-green-400 bg-green-500/10 border-green-500";
      case "cancelled":
        return "text-red-400 bg-red-500/10 border-red-500";
      default:
        return "text-gray-400 bg-gray-500/10 border-gray-500";
    }
  };

  const getTextoStatus = (status: string) => {
    switch (status) {
      case "delivered":
        return "Entregue";
      case "cancelled":
        return "Cancelado";
      default:
        return status;
    }
  };

  const getIconeStatus = (status: string) => {
    switch (status) {
      case "delivered":
        return <CheckCircle className="w-4 h-4" />;
      case "cancelled":
        return <XCircle className="w-4 h-4" />;
      default:
        return <Clock className="w-4 h-4" />;
    }
  };

  const getTextoPagamento = (metodo: string) => {
    switch (metodo) {
      case "card":
        return "Cartão";
      case "pix":
        return "PIX";
      case "cash":
        return "Dinheiro";
      default:
        return metodo;
    }
  };

  const getTextoTipo = (tipo: string) => {
    switch (tipo) {
      case "delivery":
        return "🛵 Delivery";
      case "table":
        return "🍽️ Mesa";
      default:
        return tipo;
    }
  };

  // Filtrar pedidos
  const pedidosFiltrados = pedidos.filter((pedido) => {
    const buscaLower = busca.toLowerCase();
    const matchBusca =
      pedido.customer_name.toLowerCase().includes(buscaLower) ||
      pedido.id.toLowerCase().includes(buscaLower) ||
      pedido.customer_phone?.includes(busca);

    const matchStatus = filtroStatus === "todos" || pedido.status === filtroStatus;

    return matchBusca && matchStatus;
  });

  // Estatísticas
  const estatisticas = {
    total: pedidosFiltrados.length,
    entregues: pedidosFiltrados.filter(p => p.status === "delivered").length,
    cancelados: pedidosFiltrados.filter(p => p.status === "cancelled").length,
    faturamento: pedidosFiltrados
      .filter(p => p.status === "delivered")
      .reduce((sum, p) => sum + Number(p.total), 0)
  };

  return (
    <AuthGuard>
      <div className="min-h-screen relative overflow-hidden">
        {/* Animated gradient background */}
        <div className="fixed inset-0 bg-gradient-to-br from-yellow-600/20 via-orange-600/20 to-red-600/20 animate-gradient-shift" />
        <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(251,191,36,0.1),transparent_50%)]" />
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" />

        {/* Content */}
        <div className="relative z-10">
          <MenuNavegacao />
          <div className="max-w-7xl mx-auto p-3 md:p-4">
          {/* Cabeçalho */}
          <div className="mb-6 md:mb-8 animate-fade-in">
            <h1 className="text-2xl md:text-4xl font-bold mb-4 text-white">Histórico de Pedidos</h1>

            {/* Estatísticas */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6">
              <div className="glass rounded-xl p-3 md:p-4 animate-scale-in" style={{ animationDelay: '0ms' }}>
                <p className="text-gray-400 text-xs md:text-sm mb-1">Total</p>
                <p className="text-xl md:text-2xl font-bold text-white">{estatisticas.total}</p>
              </div>
              <div className="glass rounded-xl p-3 md:p-4 animate-scale-in border-green-500/30" style={{ animationDelay: '100ms' }}>
                <p className="text-green-400 text-xs md:text-sm mb-1">Entregues</p>
                <p className="text-xl md:text-2xl font-bold text-green-400">{estatisticas.entregues}</p>
              </div>
              <div className="glass rounded-xl p-3 md:p-4 animate-scale-in border-red-500/30" style={{ animationDelay: '200ms' }}>
                <p className="text-red-400 text-xs md:text-sm mb-1">Cancelados</p>
                <p className="text-xl md:text-2xl font-bold text-red-400">{estatisticas.cancelados}</p>
              </div>
              <div className="glass rounded-xl p-3 md:p-4 animate-scale-in border-blue-500/30" style={{ animationDelay: '300ms' }}>
                <p className="text-blue-400 text-xs md:text-sm mb-1">Faturamento</p>
                <p className="text-xl md:text-2xl font-bold text-blue-400">
                  {formatCurrency(estatisticas.faturamento)}
                </p>
              </div>
            </div>

            {/* Filtros */}
            <div className="flex flex-col md:flex-row gap-3 md:gap-4 animate-fade-in-up">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="Buscar por cliente ou pedido..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:border-yellow-400 text-white placeholder-gray-500 backdrop-blur-sm transition-all text-sm md:text-base"
                />
              </div>

              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:border-yellow-400 text-white backdrop-blur-sm transition-all text-sm md:text-base"
              >
                <option value="todos" className="bg-gray-900">Todos Status</option>
                <option value="delivered" className="bg-gray-900">Entregues</option>
                <option value="cancelled" className="bg-gray-900">Cancelados</option>
              </select>

              <select
                value={filtroData}
                onChange={(e) => setFiltroData(e.target.value)}
                className="px-4 py-2 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:border-yellow-400 text-white backdrop-blur-sm transition-all text-sm md:text-base"
              >
                <option value="hoje" className="bg-gray-900">Hoje</option>
                <option value="ontem" className="bg-gray-900">Ontem</option>
                <option value="semana" className="bg-gray-900">Última Semana</option>
                <option value="mes" className="bg-gray-900">Último Mês</option>
                <option value="todos" className="bg-gray-900">Todo Período</option>
              </select>
            </div>
          </div>

          {/* Lista de Pedidos */}
          {carregando ? (
            <div className="text-center py-16 text-gray-400 animate-pulse">
              <Package className="w-16 h-16 mx-auto mb-4" />
              <p className="text-xl">Carregando histórico...</p>
            </div>
          ) : pedidosFiltrados.length === 0 ? (
            <div className="text-center py-16 text-gray-400 glass rounded-2xl animate-scale-in">
              <Package className="w-16 h-16 mx-auto mb-4 opacity-50" />
              <p className="text-xl">Nenhum pedido encontrado</p>
              <p className="mt-2 text-sm">Tente ajustar os filtros</p>
            </div>
          ) : (
            <div className="space-y-3 md:space-y-4">
              {pedidosFiltrados.map((pedido, index) => (
                <div
                  key={pedido.id}
                  className="glass glass-hover rounded-2xl p-4 md:p-6 transition-all duration-300 animate-fade-in-up"
                  style={{ animationDelay: `${index * 50}ms` }}
                >
                  {/* Cabeçalho */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg md:text-xl font-bold text-white">
                          #{pedido.id.slice(0, 8)}
                        </h3>
                        <span className={`px-2 py-1 rounded-full text-xs font-bold border bg-white/5 ${getCorStatus(pedido.status)}`}>
                          <span className="flex items-center gap-1">
                            {getIconeStatus(pedido.status)}
                            {getTextoStatus(pedido.status)}
                          </span>
                        </span>
                        <span className="text-xs text-gray-500 bg-white/5 px-2 py-1 rounded-full">
                          {getTextoTipo(pedido.delivery_type)}
                        </span>
                      </div>
                      <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-4 text-sm text-gray-400">
                        <span>{pedido.customer_name}</span>
                        {pedido.customer_phone && <span>📱 {pedido.customer_phone}</span>}
                        <span>{formatDate(pedido.created_at)}</span>
                        <span>{getTextoPagamento(pedido.payment_method)}</span>
                      </div>
                      {pedido.delivery_address && (
                        <p className="text-xs text-gray-500 mt-1">📍 {pedido.delivery_address}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-xl md:text-2xl font-bold text-green-400">
                        {formatCurrency(pedido.total)}
                      </p>
                    </div>
                  </div>

                  {/* Resumo dos Itens */}
                  <div className="border-t border-white/10 pt-3">
                    <div className="flex flex-wrap gap-2">
                      {pedido.order_items.slice(0, 5).map((item, index) => (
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
                      {pedido.order_items.length > 5 && (
                        <span className="text-xs text-gray-500 flex items-center">
                          +{pedido.order_items.length - 5} itens
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}
