"use client";
import { useEffect, useState } from "react";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { Header } from "@/components/layout/header";
import { formatCurrency, formatTime, getTimeAgo } from "@/lib/utils";
import { Package, Clock, CheckCircle, Play, ChevronRight, Bell } from "lucide-react";
import toast from "react-hot-toast";
import { getAdminAuthHeaders } from "@/lib/auth-fetch";

interface OrderItem {
    id: string;
    product_id: string;
    quantity: number;
    price: number;
    observations: string | null;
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
}

interface Order {
    id: string;
    customer_name: string;
    status: "pending" | "confirmed" | "preparing" | "ready" | "delivered" | "cancelled";
    created_at: string;
    total: number;
    delivery_type: string;
    order_items: OrderItem[];
}

export default function KitchenMonitor() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadOrders();
        const cleanup = subscribeToOrders();
        return () => {
            if (typeof cleanup === 'function') cleanup();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const loadOrders = async () => {
        setLoading(true);
        try {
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
                .in("status", ["confirmed", "preparing"])
                .order("created_at", { ascending: true });

            if (error) throw error;
            setOrders((data || []).filter((o: any) => !(o.payment_method === "pix" && o.payment_status === "pending")));
        } catch (error: any) {
            console.error("Erro ao carregar pedidos:", error);
            toast.error("Erro ao carregar pedidos da cozinha");
        } finally {
            setLoading(false);
        }
    };

    const subscribeToOrders = () => {
        const channel = supabase
            .channel("kitchen_orders")
            .on(
                "postgres_changes" as any,
                { event: "*", schema: "public", table: "orders" },
                () => {
                    loadOrders();
                    // Opcional: tocar um som para novos pedidos
                    const audio = new Audio("/sounds/notification.mp3");
                    audio.play().catch(() => { });
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    };

    const updateStatus = async (orderId: string, newStatus: string) => {
        try {
            const response = await fetch(`/api/orders/${orderId}/status`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json", ...(await getAdminAuthHeaders()) },
                body: JSON.stringify({ status: newStatus }),
            });
            if (!response.ok) {
                const payload = await response.json().catch(() => ({}));
                throw new Error(payload.error || "Erro ao atualizar status");
            }
            toast.success(`Pedido atualizado!`);
            loadOrders();
        } catch (error: any) {
            console.error("Erro ao atualizar status:", error);
            toast.error("Erro ao atualizar status");
        }
    };

    const getStatusColor = (createdAt: string) => {
        const minutes = (new Date().getTime() - new Date(createdAt).getTime()) / 60000;
        if (minutes > 30) return "border-red-500 bg-red-500/10";
        if (minutes > 15) return "border-yellow-500 bg-yellow-500/10";
        return "border-green-500 bg-green-500/10";
    };

    return (
        <div className="min-h-screen bg-black text-white">
            <Header />
            <div className="container mx-auto px-4 py-8">
                <div className="flex justify-between items-center mb-8">
                    <div className="flex items-center gap-3">
                        <h1 className="text-3xl font-bold">Monitor de Cozinha (KDS)</h1>
                        <span className="bg-primary-yellow text-black px-3 py-1 rounded-full text-sm font-bold">
                            {orders.length} PEDIDOS
                        </span>
                    </div>
                    <button
                        onClick={loadOrders}
                        className="p-2 hover:bg-gray-800 rounded-full transition"
                        title="Atualizar"
                    >
                        <Bell className="w-6 h-6 text-gray-400" />
                    </button>
                </div>

                {loading ? (
                    <div className="flex justify-center items-center h-64">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-primary-yellow"></div>
                    </div>
                ) : orders.length === 0 ? (
                    <div className="text-center py-20 bg-gray-900 rounded-xl border border-dashed border-gray-700">
                        <Package className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                        <h2 className="text-xl font-medium text-gray-400">Nenhum pedido pendente na cozinha</h2>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                        {orders.map((order) => (
                            <div
                                key={order.id}
                                className={`flex flex-col rounded-xl border-2 transition-all duration-300 ${getStatusColor(order.created_at)}`}
                            >
                                {/* Header do Card */}
                                <div className="p-4 border-b border-white/10 flex justify-between items-start">
                                    <div>
                                        <h3 className="font-bold text-lg leading-tight uppercase">
                                            {order.customer_name}
                                        </h3>
                                        <div className="flex items-center gap-2 text-sm text-gray-400 mt-1">
                                            <Clock className="w-4 h-4" />
                                            {formatTime(order.created_at)} ({getTimeAgo(order.created_at)})
                                        </div>
                                    </div>
                                    <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${order.status === "pending" || order.status === "confirmed" ? "bg-blue-500" : "bg-orange-500"
                                        }`}>
                                        {order.status === "pending" || order.status === "confirmed" ? "Pendente" : "Preparando"}
                                    </span>
                                </div>

                                {/* Itens do Pedido */}
                                <div className="flex-grow p-4 space-y-3">
                                    {order.order_items.map((item) => (
                                        <div key={item.id} className="bg-white/5 rounded-lg p-3 border border-white/10">
                                            {/* Cabeçalho do item */}
                                            <div className="flex items-start gap-3 mb-2">
                                                <span className="bg-red-600 text-white px-2 py-1 rounded-full text-xs font-bold min-w-[30px] text-center">
                                                    {item.quantity}x
                                                </span>
                                                <div className="flex-1">
                                                    <p className="font-semibold text-white text-sm">{item.products?.name}</p>
                                                    {item.products?.description && (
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

                                {/* Footer/Ações */}
                                <div className="p-4 bg-black/40 mt-auto flex gap-2">
                                    {order.status === "confirmed" || order.status === "pending" ? (
                                        <button
                                            onClick={() => updateStatus(order.id, "preparing")}
                                            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition"
                                        >
                                            <Play className="w-5 h-5" />
                                            PREPARAR
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => updateStatus(order.id, "ready")}
                                            className="flex-1 bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition"
                                        >
                                            <CheckCircle className="w-5 h-5" />
                                            PRONTO
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
