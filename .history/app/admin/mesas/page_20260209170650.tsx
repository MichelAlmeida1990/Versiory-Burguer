"use client";
import { useEffect, useState } from "react";
import { Product } from "@/lib/supabase";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { Header } from "@/components/layout/header";
import { formatCurrency, formatTime } from "@/lib/utils";
import { LayoutGrid, Users, CheckCircle, Clock, MoreVertical, Plus, Utensils, QrCode, Printer, X } from "lucide-react";
import toast from "react-hot-toast";
import { QRCodeSVG } from "qrcode.react";

interface Table {
    id: string;
    number: number;
    status: "free" | "occupied" | "attention";
    current_order_id: string | null;
    orders?: {
        total: number;
        customer_name: string;
        created_at: string;
    };
}

export default function TablesMap() {
    const [tables, setTables] = useState<Table[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedTableForQr, setSelectedTableForQr] = useState<Table | null>(null);
    const [selectedTableDetails, setSelectedTableDetails] = useState<any | null>(null);
    const [products, setProducts] = useState<Product[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [showQrModal, setShowQrModal] = useState(false);
    const [addingItemId, setAddingItemId] = useState<string | null>(null);

    useEffect(() => {
        loadTables();
        loadProducts();
        const cleanup = subscribeToTables();
        return () => {
            if (typeof cleanup === 'function') cleanup();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const loadProducts = async () => {
        const { data } = await supabase.from("products").select("*").eq("available", true).order("name");
        setProducts(data || []);
    };

    const loadTables = async () => {
        setLoading(true);
        try {
            // Nota: orders(*) aqui assume que você tem a relação configurada. 
            // Se der erro no banco pausado, o try/catch vai segurar.
            const { data, error } = await supabase
                .from("tables")
                .select(`
          *,
          orders:current_order_id (
            total,
            customer_name,
            created_at
          )
        `)
                .order("number", { ascending: true });

            if (error) throw error;
            setTables(data || []);
        } catch (error: any) {
            console.error("Erro ao carregar mesas:", error);
            // Se o banco estiver pausado, mostraremos um estado mais amigável
            if (error.message?.includes("fetch")) {
                toast.error("Banco de dados ainda indisponível. Conectando...");
            }
        } finally {
            setLoading(false);
        }
    };

    const handleOpenTable = async (table: Table) => {
        const customerName = prompt(`Abrir Mesa ${table.number} - Nome do Cliente (Opcional):`);
        if (customerName === null) return; // Cancelou

        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                toast.error("Sessão expirada. Faça login novamente.");
                return;
            }

            const response = await fetch("/api/orders", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: customerName || `Mesa ${table.number}`,
                    deliveryType: "table",
                    table_id: table.id,
                    userId: user.id, // Enviar o ID do restaurante
                    items: [],
                    total: 0
                }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                console.error("❌ Erro ao abrir mesa:", errorData);
                throw new Error(errorData.details || errorData.error || "Erro ao abrir mesa");
            }

            toast.success(`Mesa ${table.number} aberta!`);
            loadTables();
        } catch (error: any) {
            console.error("❌ Erro completo:", error);
            toast.error(error.message || "Erro ao abrir mesa");
        }
    };

    const handleCloseTable = async (table: Table) => {
        if (!confirm(`Deseja realmente fechar a Mesa ${table.number} e liberá-la?`)) return;

        try {
            // 1. Atualizar status da mesa
            const { error: tableError } = await supabase
                .from("tables")
                .update({
                    status: "free",
                    current_order_id: null
                })
                .eq("id", table.id);

            if (tableError) throw tableError;

            // 2. Opcional: Atualizar status do pedido para 'delivered' ou 'completed'
            if (table.current_order_id) {
                await supabase
                    .from("orders")
                    .update({ status: "delivered" })
                    .eq("id", table.current_order_id);
            }

            toast.success(`Mesa ${table.number} liberada!`);
            setSelectedTableDetails(null);
            loadTables();
        } catch (error) {
            console.error("Erro ao fechar mesa:", error);
            toast.error("Erro ao fechar mesa");
        }
    };

    const handleAddItemToOrder = async (orderId: string, productId: string, quantity: number = 1) => {
        setAddingItemId(productId);
        try {
            const product = products.find(p => p.id === productId);
            if (!product) return;

            // 1. Inserir item no pedido
            const { error: itemError } = await supabase
                .from("order_items")
                .insert({
                    order_id: orderId,
                    product_id: productId,
                    quantity: quantity,
                    price: product.price
                });

            if (itemError) throw itemError;

            // 2. Atualizar total do pedido
            const { data: orderData } = await supabase.from("orders").select("total").eq("id", orderId).single();
            const currentTotal = orderData?.total || 0;
            const newTotal = currentTotal + (product.price * quantity);

            await supabase
                .from("orders")
                .update({ total: newTotal })
                .eq("id", orderId);

            // 3. Baixa de Estoque
            if (product.track_stock) {
                const newStock = (product.stock_quantity || 0) - quantity;
                await supabase
                    .from("products")
                    .update({ stock_quantity: Math.max(0, newStock) })
                    .eq("id", productId);
                loadProducts(); // Recarregar estoque local
            }

            toast.success(`${product.name} adicionado!`);

            // Recarregar os detalhes da mesa para atualizar o total no modal
            if (selectedTableDetails) {
                const { data: updatedTable } = await supabase
                    .from("tables")
                    .select("*, orders:current_order_id(*)")
                    .eq("id", selectedTableDetails.id)
                    .single();
                if (updatedTable) setSelectedTableDetails(updatedTable);
            }

            loadTables();
        } catch (error) {
            console.error("Erro ao adicionar item:", error);
            toast.error("Erro ao adicionar item");
        } finally {
            setAddingItemId(null);
        }
    };

    const subscribeToTables = () => {
        const channel = supabase
            .channel("tables_changes")
            .on(
                "postgres_changes" as any,
                { event: "*", schema: "public", table: "tables" },
                () => loadTables()
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    };

    const getStatusInfo = (status: string) => {
        switch (status) {
            case "occupied":
                return { color: "bg-orange-600 border-orange-500", text: "Ocupada", icon: Users };
            case "attention":
                return { color: "bg-red-600 border-red-500 animate-pulse", text: "Atenção", icon: Clock };
            default:
                return { color: "bg-green-600 border-green-500", text: "Livre", icon: CheckCircle };
        }
    };

    return (
        <div className="min-h-screen bg-black text-white">
            <Header />
            <div className="container mx-auto px-4 py-8">
                <div className="flex justify-between items-center mb-8">
                    <div>
                        <h1 className="text-3xl font-bold flex items-center gap-3">
                            <LayoutGrid className="text-primary-yellow" />
                            Mapa de Mesas
                        </h1>
                        <p className="text-gray-400 mt-1">Gerencie o atendimento do salão em tempo real</p>
                    </div>
                    <button
                        disabled // Placeholder para futura função
                        className="flex items-center gap-2 bg-primary-yellow text-black px-4 py-2 rounded-lg font-bold opacity-50 cursor-not-allowed"
                    >
                        <Plus className="w-5 h-5" />
                        NOVA MESA
                    </button>
                </div>

                {loading && tables.length === 0 ? (
                    <div className="flex justify-center items-center h-64">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-primary-yellow"></div>
                    </div>
                ) : tables.length === 0 ? (
                    <div className="text-center py-20 bg-gray-900 rounded-xl border border-dashed border-gray-700">
                        <Utensils className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                        <h2 className="text-xl font-medium text-gray-400">Nenhuma mesa encontrada</h2>
                        <p className="text-gray-500 mt-2">Certifique-se de aplicar o script SQL no seu Supabase.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-6">
                        {tables.map((table) => {
                            const info = getStatusInfo(table.status);
                            const Icon = info.icon;

                            return (
                                <div
                                    key={table.id}
                                    className={`relative group rounded-2xl border-2 p-6 flex flex-col items-center transition-all duration-300 hover:scale-105 ${info.color} ${table.status === "free" ? "bg-opacity-10" : "bg-opacity-20"
                                        }`}
                                >
                                    <div className="absolute top-2 left-2 flex gap-1 group-hover:opacity-100 transition">
                                        <button
                                            onClick={() => setSelectedTableForQr(table)}
                                            className="p-1.5 rounded-full bg-white/5 hover:bg-primary-yellow hover:text-black transition"
                                            title="Gerar QRCode"
                                        >
                                            <QrCode className="w-4 h-4" />
                                        </button>
                                    </div>

                                    <button className="absolute top-2 right-2 p-1 rounded-full hover:bg-white/10 opacity-0 group-hover:opacity-100 transition">
                                        <MoreVertical className="w-5 h-5 text-gray-400" />
                                    </button>

                                    <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 border-2 ${info.color} bg-black/40`}>
                                        <span className="text-2xl font-black">{table.number}</span>
                                    </div>

                                    <div className="text-center">
                                        <p className={`text-xs font-bold uppercase tracking-widest mb-1 ${table.status === "free" ? "text-green-500" :
                                            table.status === "occupied" ? "text-orange-500" : "text-red-500"
                                            }`}>
                                            {info.text}
                                        </p>

                                        {table.status !== "free" && table.orders && (
                                            <div className="mt-2 text-sm">
                                                <p className="font-bold truncate max-w-[120px]">
                                                    {table.orders.customer_name || "Mesa " + table.number}
                                                </p>
                                                <p className="text-primary-yellow font-medium">
                                                    {formatCurrency(table.orders.total)}
                                                </p>
                                                <p className="text-[10px] text-gray-400 mt-1">
                                                    Desde {formatTime(table.orders.created_at)}
                                                </p>
                                            </div>
                                        )}
                                    </div>

                                    <div className="mt-6 w-full">
                                        {table.status === "free" ? (
                                            <button
                                                onClick={() => handleOpenTable(table)}
                                                className="w-full bg-white/5 hover:bg-white/10 text-white text-xs py-2 rounded-lg font-bold transition"
                                            >
                                                ABRIR MESA
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => setSelectedTableDetails(table)}
                                                className="w-full bg-white/10 hover:bg-white/20 text-white text-xs py-2 rounded-lg font-bold transition"
                                            >
                                                VER PEDIDO
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Legenda */}
                <div className="mt-12 flex flex-wrap gap-6 justify-center text-sm text-gray-400 bg-gray-900/50 p-6 rounded-2xl border border-gray-800">
                    <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-green-600"></div>
                        <span>Livre (Pronta para uso)</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-orange-600"></div>
                        <span>Ocupada (Em atendimento)</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-red-600 animate-pulse"></div>
                        <span>Atenção (Pedido longo ou erro)</span>
                    </div>
                </div>
            </div>

            {/* Modal de QRCode */}
            {selectedTableForQr && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <div className="bg-white text-black rounded-3xl p-8 max-w-sm w-full relative">
                        <button
                            onClick={() => setSelectedTableForQr(null)}
                            className="absolute top-4 right-4 p-2 hover:bg-gray-100 rounded-full transition"
                        >
                            <X className="w-6 h-6" />
                        </button>

                        <div id="qr-to-print" className="flex flex-col items-center text-center">
                            <div className="bg-primary-yellow px-4 py-2 rounded-full mb-6 text-sm font-black uppercase tracking-widest text-black">
                                Versiory Burguer
                            </div>

                            <h2 className="text-3xl font-black mb-1">MESA {selectedTableForQr.number}</h2>
                            <p className="text-gray-500 mb-8 text-sm">Escaneie para ver o cardápio</p>

                            <div className="bg-white p-6 rounded-2xl shadow-2xl border-4 border-primary-yellow">
                                <QRCodeSVG
                                    value={`${typeof window !== 'undefined' ? window.location.origin : ''}/cardapio?mesa=${selectedTableForQr.number}`}
                                    size={200}
                                    level="H"
                                    includeMargin={true}
                                />
                            </div>

                            <div className="mt-8 text-[10px] text-gray-400 font-medium">
                                POWERED BY VERSIORY-SYSTEM
                            </div>
                        </div>

                        <div className="mt-8 grid grid-cols-1 gap-3">
                            <button
                                onClick={() => {
                                    const printContent = document.getElementById('qr-to-print');
                                    const windowPrint = window.open('', '', 'left=0,top=0,width=800,height=900,toolbar=0,scrollbars=0,status=0');
                                    if (windowPrint && printContent) {
                                        windowPrint.document.write(`
                      <html>
                        <head>
                          <title>Imprimir QRCode Mesa ${selectedTableForQr.number}</title>
                          <style>
                            body { font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; }
                            .print-container { text-align: center; border: 2px solid #EEE; padding: 40px; border-radius: 20px; }
                            h2 { font-size: 40px; margin: 10px 0; }
                            p { color: #666; font-size: 18px; margin-bottom: 20px; }
                            .badge { background: #FFD700; padding: 5px 15px; border-radius: 20px; font-weight: bold; margin-bottom: 20px; display: inline-block; }
                          </style>
                        </head>
                        <body>
                          <div class="print-container">
                            ${printContent.innerHTML}
                          </div>
                          <script>
                            setTimeout(() => {
                              window.print();
                              window.close();
                            }, 500);
                          </script>
                        </body>
                      </html>
                    `);
                                        windowPrint.document.close();
                                        windowPrint.focus();
                                    }
                                }}
                                className="flex items-center justify-center gap-2 bg-black text-white py-4 rounded-xl font-bold hover:bg-gray-800 transition"
                            >
                                <Printer className="w-5 h-5" />
                                ```
                                IMPRIMIR AGORA
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Modal de Detalhes da Mesa / Fechamento */}
            {selectedTableDetails && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8 max-w-lg w-full relative text-white">
                        <button
                            onClick={() => setSelectedTableDetails(null)}
                            className="absolute top-4 right-4 p-2 hover:bg-white/10 rounded-full transition"
                        >
                            <X className="w-6 h-6 text-gray-400" />
                        </button>

                        <div className="mb-6">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="w-12 h-12 bg-orange-600 rounded-full flex items-center justify-center font-black text-xl">
                                    {selectedTableDetails.number}
                                </div>
                                <div>
                                    <h2 className="text-2xl font-bold">Resumo da Mesa</h2>
                                    <p className="text-gray-400 text-sm">
                                        {selectedTableDetails.orders?.customer_name || 'Cliente'} • Aberta às {formatTime(selectedTableDetails.orders?.created_at || '')}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-4 mb-8">
                            <div className="bg-black/40 rounded-xl border border-gray-800 p-4">
                                <div className="flex justify-between items-center mb-4">
                                    <span className="text-gray-400 text-sm font-bold uppercase tracking-wider">Produtos na Comanda</span>
                                    <span className="text-xl font-black text-primary-yellow">
                                        {formatCurrency(selectedTableDetails.orders?.total || 0)}
                                    </span>
                                </div>

                                {/* Lista Simplificada de Itens */}
                                <div className="space-y-2 mb-6 max-h-[20vh] overflow-y-auto">
                                    <p className="text-[10px] text-gray-500 italic text-center">Itens aparecerão no painel de pedidos e cozinha imediatamente.</p>
                                </div>

                                {/* Adição de Novos Itens */}
                                <div className="border-t border-gray-800 pt-4">
                                    <p className="text-xs font-bold text-gray-400 mb-3 uppercase tracking-widest">Adicionar Item Manual</p>
                                    <div className="flex gap-2 mb-4">
                                        <input
                                            type="text"
                                            placeholder="Buscar produto..."
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            className="bg-black border border-gray-800 rounded-lg px-3 py-2 text-sm flex-1 outline-none focus:border-primary-yellow transition"
                                        />
                                    </div>
                                    <div className="space-y-2 max-h-[30vh] overflow-y-auto pr-2 custom-scrollbar">
                                        {products
                                            .filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()))
                                            .slice(0, 10)
                                            .map(product => (
                                                <div key={product.id} className="flex items-center justify-between p-2 bg-white/5 rounded-lg border border-transparent hover:border-gray-700 transition">
                                                    <div>
                                                        <p className="text-sm font-bold">{product.name}</p>
                                                        <p className="text-[10px] text-primary-yellow font-black">{formatCurrency(product.price)}</p>
                                                    </div>
                                                    <button
                                                        onClick={() => handleAddItemToOrder(selectedTableDetails.current_order_id, product.id)}
                                                        disabled={addingItemId === product.id}
                                                        className={`bg-primary-yellow text-black p-1.5 rounded-lg transition hover:scale-105 active:scale-95 ${addingItemId === product.id ? 'opacity-50 animate-pulse' : ''}`}
                                                    >
                                                        <Plus className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            ))}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <button
                                onClick={() => setSelectedTableDetails(null)}
                                className="bg-gray-800 hover:bg-gray-700 text-white py-4 rounded-xl font-bold transition"
                            >
                                VOLTAR
                            </button>
                            <button
                                onClick={() => handleCloseTable(selectedTableDetails)}
                                className="bg-green-600 hover:bg-green-700 text-white py-4 rounded-xl font-bold transition flex items-center justify-center gap-2"
                            >
                                <CheckCircle className="w-5 h-5" />
                                FECHAR CONTA
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

