"use client";

import { useEffect, useState } from "react";
import { formatDate, formatCurrency } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { CheckCircle, XCircle, Clock, Package, Search, Filter } from "lucide-react";
import toast from "react-hot-toast";
import { MenuNavegacao } from "@/components/navigation/menu-navegacao";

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

  useEffect(() => {
    carregarPedidos();
  }, [filtroData]);

  const carregarPedidos = async () => {
    setCarregando(true);
    try {
      let query = supabase
        .from("orders")
        .select(`
          *,
          order_items (
            quantity,
            products (name)
          )
        `)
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
  };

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
    <div className="min-h-screen bg-black text-white">
      <MenuNavegacao />
      <div className="max-w-7xl mx-auto p-3 md:p-4">
        {/* Cabeçalho */}
        <div className="mb-6 md:mb-8">
          <h1 className="text-2xl md:text-4xl font-bold mb-4">Histórico de Pedidos</h1>
          
          {/* Estatísticas */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6">
            <div className="bg-gray-900 rounded-lg p-3 md:p-4 border border-gray-800">
              <p className="text-gray-400 text-xs md:text-sm mb-1">Total</p>
              <p className="text-xl md:text-2xl font-bold">{estatisticas.total}</p>
            </div>
            <div className="bg-green-900/20 rounded-lg p-3 md:p-4 border border-green-800">
              <p className="text-green-400 text-xs md:text-sm mb-1">Entregues</p>
              <p className="text-xl md:text-2xl font-bold text-green-400">{estatisticas.entregues}</p>
            </div>
            <div className="bg-red-900/20 rounded-lg p-3 md:p-4 border border-red-800">
              <p className="text-red-400 text-xs md:text-sm mb-1">Cancelados</p>
              <p className="text-xl md:text-2xl font-bold text-red-400">{estatisticas.cancelados}</p>
            </div>
            <div className="bg-blue-900/20 rounded-lg p-3 md:p-4 border border-blue-800">
              <p className="text-blue-400 text-xs md:text-sm mb-1">Faturamento</p>
              <p className="text-xl md:text-2xl font-bold text-blue-400">
                {formatCurrency(estatisticas.faturamento)}
              </p>
            </div>
          </div>

          {/* Filtros */}
          <div className="flex flex-col md:flex-row gap-3 md:gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Buscar por cliente ou pedido..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-gray-900 border border-gray-800 rounded-lg focus:outline-none focus:border-blue-500 text-sm md:text-base"
              />
            </div>
            
            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              className="px-4 py-2 bg-gray-900 border border-gray-800 rounded-lg focus:outline-none focus:border-blue-500 text-sm md:text-base"
            >
              <option value="todos">Todos Status</option>
              <option value="delivered">Entregues</option>
              <option value="cancelled">Cancelados</option>
            </select>

            <select
              value={filtroData}
              onChange={(e) => setFiltroData(e.target.value)}
              className="px-4 py-2 bg-gray-900 border border-gray-800 rounded-lg focus:outline-none focus:border-blue-500 text-sm md:text-base"
            >
              <option value="hoje">Hoje</option>
              <option value="ontem">Ontem</option>
              <option value="semana">Última Semana</option>
              <option value="mes">Último Mês</option>
              <option value="todos">Todo Período</option>
            </select>
          </div>
        </div>

        {/* Lista de Pedidos */}
        {carregando ? (
          <div className="text-center py-16 text-gray-400">
            <Package className="w-16 h-16 mx-auto mb-4 animate-spin" />
            <p className="text-xl">Carregando histórico...</p>
          </div>
        ) : pedidosFiltrados.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <Package className="w-16 h-16 mx-auto mb-4" />
            <p className="text-xl">Nenhum pedido encontrado</p>
            <p className="mt-2">Tente ajustar os filtros</p>
          </div>
        ) : (
          <div className="space-y-3 md:space-y-4">
            {pedidosFiltrados.map((pedido) => (
              <div
                key={pedido.id}
                className="bg-gray-900 rounded-lg p-4 md:p-6 border border-gray-800 hover:border-gray-700 transition"
              >
                {/* Cabeçalho */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg md:text-xl font-bold">
                        #{pedido.id.slice(0, 8)}
                      </h3>
                      <span className={`px-2 py-1 rounded-full text-xs font-bold border ${getCorStatus(pedido.status)}`}>
                        <span className="flex items-center gap-1">
                          {getIconeStatus(pedido.status)}
                          {getTextoStatus(pedido.status)}
                        </span>
                      </span>
                      <span className="text-xs text-gray-500">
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
                <div className="border-t border-gray-800 pt-3">
                  <div className="flex flex-wrap gap-2">
                    {pedido.order_items.slice(0, 5).map((item, index) => (
                      <span key={index} className="text-xs bg-gray-800 px-2 py-1 rounded">
                        {item.quantity}x {item.products.name}
                      </span>
                    ))}
                    {pedido.order_items.length > 5 && (
                      <span className="text-xs text-gray-500">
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
  );
}
