"use client";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Header } from "@/components/layout/header";
import { Product, Category } from "@/lib/supabase";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { formatCurrency, formatDate, formatTime, formatDateTime, getTimeAgo } from "@/lib/utils";
import {
  Plus, Edit, Trash2, Package, Users, DollarSign, TrendingUp,
  Calendar, ShoppingBag, LogOut, LayoutGrid, ArrowRight,
  Bike, ChefHat, Check, Circle, Monitor, Clock, History, Filter
} from "lucide-react";
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import Link from "next/link";
import toast from "react-hot-toast";
import { AuthGuard } from "@/components/admin/auth-guard";
import { getAdminAuthHeaders } from "@/lib/auth-fetch";
import { PromotionsPanel } from "@/components/admin/promotions-panel";
import { WhatsAppStatusButton } from "@/components/admin/whatsapp-status-button";

// Componente para evitar erro de hidratação com getTimeAgo
function TimeAgo({ date }: { date: Date | string }) {
  const [timeAgo, setTimeAgo] = useState("");

  useEffect(() => {
    setTimeAgo(getTimeAgo(date));
    const interval = setInterval(() => {
      setTimeAgo(getTimeAgo(date));
    }, 60000); // Atualizar a cada minuto

    return () => clearInterval(interval);
  }, [date]);

  return <span>{timeAgo || "carregando..."}</span>;
}

function AdminContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<"dashboard" | "products" | "orders" | "categories" | "promotions">(
    initialTab === "promotions" || initialTab === "products" || initialTab === "orders" || initialTab === "categories"
      ? initialTab
      : "dashboard"
  );
  const [orderFilter, setOrderFilter] = useState<"all" | "delivery" | "table">("all");
  const [orderView, setOrderView] = useState<"board" | "history">("board");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [isClient, setIsClient] = useState(false); // Para evitar hydration
  const [stats, setStats] = useState({
    totalOrders: 0,
    totalRevenue: 0,
    pendingOrders: 0,
    todayRevenue: 0,
    todayOrders: 0,
    weekRevenue: 0,
    weekOrders: 0,
    monthRevenue: 0,
    monthOrders: 0,
  });
  const [salesData, setSalesData] = useState<any[]>([]);
  const [revenueData, setRevenueData] = useState<any[]>([]);
  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null); // Flag para evitar conflitos

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    loadData();
    
    // Obter restaurantId para o realtime
    const setupRealtime = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const cleanup = subscribeToOrders(user.id);
        return cleanup;
      }
      return () => {};
    };
    
    setupRealtime().then(cleanup => {
      return () => {
        if (typeof cleanup === 'function') cleanup();
      };
    });
    
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subscribeToOrders = (currentRestaurantId: string) => {
    console.log("🔧 Admin: Configurando realtime para restaurante", currentRestaurantId);
    
    const channel = supabase
      .channel("admin_orders_changes")
      .on(
        "postgres_changes" as any,
        { 
          event: "*", 
          schema: "public", 
          table: "orders",
        },
        (payload) => {
          console.log("🔄 Admin: Mudança detectada nos pedidos:", payload);
          console.log("🔄 Admin: updatingOrderId atual:", updatingOrderId);
          
          // Se for UPDATE e não for o pedido que estamos atualizando manualmente
          if (payload.eventType === 'UPDATE' && payload.new) {
            // Evitar conflito se estamos atualizando manualmente
            if (updatingOrderId === payload.new.id) {
              console.log("⏭️ Admin: Ignorando atualização do pedido que está sendo atualizado manualmente", {
                updatingOrderId,
                payloadId: payload.new.id
              });
              return;
            }
            
            console.log("✅ Admin: Aplicando atualização do realtime", {
              oldStatus: payload.old?.status,
              newStatus: payload.new.status,
              orderId: payload.new.id
            });
            
            setOrders((prevOrders) =>
              prevOrders.map((order) =>
                order.id === payload.new.id ? { ...order, ...payload.new } : order
              )
            );
          } else {
            // Para outros eventos, recarregar tudo
            console.log("🔄 Admin: Recarregando todos os pedidos (evento não UPDATE)...");
            loadData();
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log("✅ Admin: Realtime conectado para pedidos");
        } else if (status === 'CHANNEL_ERROR') {
          console.error("❌ Admin: Erro no realtime");
        }
      });

    return () => {
      console.log("🔧 Admin: Removendo canal realtime");
      supabase.removeChannel(channel);
    };
  };

  useEffect(() => {
    // Resetar estados de loading quando mudar de aba
    if (activeTab === "products") {
      setLoadingProducts(true);
      setProductsError(null);
    } else if (activeTab === "categories") {
      setLoadingCategories(true);
    } else if (activeTab === "orders") {
      setLoadingOrders(true);
    }

    // Só recarregar dados se não for a aba de pedidos (para evitar conflito com realtime)
    if (activeTab !== "orders") {
      loadData();
    } else {
      // Se for aba de pedidos, só carregar se não tiver dados
      if (orders.length === 0) {
        loadData();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== "orders") return;

    const interval = setInterval(() => {
      loadData();
    }, 4000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const loadData = async () => {
    try {
      // Obter usuário logado para filtrar dados
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        console.error("Usuário não autenticado");
        return;
      }

      const restaurantId = user.id;

      if (activeTab === "products" || activeTab === "dashboard") {
        setLoadingProducts(true);
        setProductsError(null);
        try {
          // Para o demo, buscar produtos antigos (sem restaurant_id) + produtos do demo
          // Para outros restaurantes, buscar apenas seus produtos
          let query = supabase.from("products").select("*");
          
          if (restaurantId === "f5f457d9-821e-4a21-9029-e181b1bee792") {
            // Demo: busca produtos antigos (NULL) e produtos do demo
            query = query.or("restaurant_id.is.null,restaurant_id.eq." + restaurantId);
          } else {
            // Outros restaurantes: busca apenas seus produtos
            query = query.eq("restaurant_id", restaurantId);
          }
          
          const { data: productsData, error: productsError } = await query
            .select("id, name, description, price, image, category_id, available, has_options, created_at, updated_at")
            .order("name");

          if (productsError) {
            console.error("Erro ao carregar produtos:", productsError);
            setProductsError("Erro ao carregar produtos. Tente recarregar a página.");
            setProducts([]);
          } else {
            setProducts(productsData || []);
            setProductsError(null);
          }
        } catch (error: any) {
          console.error("Erro ao carregar produtos:", error);
          setProductsError("Erro ao carregar produtos. Tente recarregar a página.");
          setProducts([]);
        } finally {
          setLoadingProducts(false);
        }
      }

      if (activeTab === "categories" || activeTab === "dashboard") {
        setLoadingCategories(true);
        try {
          // Categorias são globais, não filtrar por restaurante
          const { data: categoriesData, error: categoriesError } = await supabase
            .from("categories")
            .select("*")
            .order("order");

          if (categoriesError) {
            console.error("Erro ao carregar categorias:", categoriesError);
            toast.error("Erro ao carregar categorias");
            setCategories([]);
          } else {
            setCategories(categoriesData || []);
          }
        } catch (error: any) {
          console.error("Erro ao carregar categorias:", error);
          toast.error("Erro ao carregar categorias");
          setCategories([]);
        } finally {
          setLoadingCategories(false);
        }
      }

      if (activeTab === "orders" || activeTab === "dashboard") {
        setLoadingOrders(true);
        // Filtrar pedidos apenas do restaurante logado (user já foi obtido acima)
        // IMPORTANTE: user_id na tabela orders armazena o restaurant_id como string
        // Usar comparação exata com o UUID do restaurante logado
        const restaurantIdString = String(restaurantId).trim();

        console.log("🔍 Buscando pedidos para o restaurante:", restaurantIdString);

        // Carregar pedidos com itens para dashboard
        const { data: ordersData, error: ordersError } = await supabase
          .from("orders")
          .select(`
            *,
            order_items (
              *,
              products (*)
            )
          `)
          .order("created_at", { ascending: false })
          .limit(500);

        if (ordersError) {
          console.error("❌ Erro ao buscar pedidos:", ordersError);
          toast.error("Erro ao carregar pedidos");
        } else {
          console.log("✅ Pedidos encontrados:", ordersData?.length || 0);

          // Usar todos os pedidos retornados
          setOrders(ordersData || []);
          console.log("📋 Todos os pedidos:", ordersData?.map(o => ({
            id: o.id.substring(0, 8),
            customer_name: o.customer_name,
            status: o.status,
            delivery_type: o.delivery_type,
            table_id: o.table_id ? o.table_id.substring(0, 8) : null,
            items_count: o.order_items?.length || 0
          })));
          const activeOrders = (ordersData || []).filter((o) =>
            o.status !== "cancelled" &&
            !(o.payment_method === "pix" && o.payment_status === "pending") &&
            !["expired", "cancelled", "refunded"].includes(o.payment_status || "")
          );

          // Calcular métricas usando apenas os pedidos validados deste restaurante
          const now = new Date();
          const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
          const monthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);

          const todayOrders = activeOrders.filter(o => new Date(o.created_at) >= today);
          const weekOrders = activeOrders.filter(o => new Date(o.created_at) >= weekAgo);
          const monthOrders = activeOrders.filter(o => new Date(o.created_at) >= monthAgo);

          setStats({
            totalOrders: (ordersData || []).length,
            totalRevenue: activeOrders.reduce((sum, o) => sum + Number(o.total), 0),
            pendingOrders: (ordersData || []).filter((o: any) => o.status === "pending" && !(o.payment_method === "pix" && o.payment_status === "pending")).length,
            todayRevenue: todayOrders.reduce((sum, o) => sum + Number(o.total), 0),
            todayOrders: todayOrders.length,
            weekRevenue: weekOrders.reduce((sum, o) => sum + Number(o.total), 0),
            weekOrders: weekOrders.length,
            monthRevenue: monthOrders.reduce((sum, o) => sum + Number(o.total), 0),
            monthOrders: monthOrders.length,
          });

          // Processar dados para gráficos usando todos os pedidos
          processChartData(activeOrders);
          processTopProducts(ordersData || []);
          processPaymentMethods(activeOrders);
        }
        setLoadingOrders(false);
      }
    } catch (error) {
      console.error("Erro ao carregar dados:", error);
      toast.error("Erro ao carregar dados");
      setLoadingProducts(false);
      setLoadingCategories(false);
      setLoadingOrders(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir este produto? Esta ação não pode ser desfeita.")) return;

    try {
      console.log("Iniciando exclusão do produto:", id);

      // Buscar o produto para obter a URL da imagem
      const { data: product, error: productError } = await supabase
        .from("products")
        .select("image")
        .eq("id", id)
        .single();

      if (productError) {
        console.error("Erro ao buscar produto:", productError);
        toast.error("Erro ao buscar produto: " + productError.message);
        return;
      }

      if (!product) {
        toast.error("Produto não encontrado");
        return;
      }

      // Verificar se há pedidos com este produto
      const { data: orderItems, error: orderItemsError } = await supabase
        .from("order_items")
        .select("id")
        .eq("product_id", id)
        .limit(1);

      if (orderItemsError) {
        console.error("Erro ao verificar pedidos:", orderItemsError);
        toast.error("Erro ao verificar pedidos: " + orderItemsError.message);
        return;
      }

      if (orderItems && orderItems.length > 0) {
        // Se houver pedidos, apenas desativar o produto
        console.log("Produto tem pedidos, desativando...");
        const { error, data } = await supabase
          .from("products")
          .update({ available: false })
          .eq("id", id)
          .select();

        if (error) {
          console.error("Erro ao desativar produto:", error);
          console.error("Detalhes:", error.message, error.details, error.hint);
          toast.error("Erro ao desativar: " + error.message);
          return;
        }

        console.log("Produto desativado com sucesso:", data);
        // Atualizar estado local
        setProducts((prevProducts) =>
          prevProducts.map((p) => p.id === id ? { ...p, available: false } : p)
        );
        toast.success("Produto desativado (existe em pedidos anteriores)!");
      } else {
        // Se não houver pedidos, pode deletar completamente
        console.log("Produto não tem pedidos, deletando permanentemente...");

        // Deletar imagem do storage se existir e for do Supabase Storage
        if (product?.image) {
          const imageUrl = product.image;
          // Verificar se é uma URL do Supabase Storage
          if (imageUrl.includes('/storage/v1/object/public/images/')) {
            // Extrair o caminho do arquivo da URL
            const urlParts = imageUrl.split('/storage/v1/object/public/images/');
            if (urlParts.length > 1) {
              const filePath = urlParts[1];
              console.log("Deletando imagem do storage:", filePath);
              // Deletar do storage (ignorar erros se o arquivo não existir)
              try {
                const { error: storageError } = await supabase.storage
                  .from('images')
                  .remove([filePath]);
                if (storageError) {
                  console.warn("Erro ao deletar imagem do storage:", storageError);
                } else {
                  console.log("Imagem deletada do storage com sucesso");
                }
              } catch (storageError) {
                console.warn("Erro ao deletar imagem do storage (pode não existir):", storageError);
                // Continuar mesmo se falhar ao deletar a imagem
              }
            }
          }
        }

        // Deletar o produto via API server-side
        console.log("Deletando produto do banco de dados (API)...");

        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (!token) {
          toast.error("Você precisa estar logado para excluir produtos");
          return;
        }

        const res = await fetch(`/api/admin/products/${id}`, {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        const json = await res.json();
        if (!res.ok) {
          console.error('Erro ao deletar produto (server):', json);
          toast.error(json?.error || 'Erro ao deletar produto');
          return;
        }

        console.log('Produto deletado com sucesso (api):', json);
        setProducts((prevProducts) => prevProducts.filter((p) => p.id !== id));
        toast.success("Produto excluído permanentemente!");
      }
    } catch (error: any) {
      console.error("Erro ao excluir produto:", error);
      const errorMessage = error.message || error.details || "Erro ao excluir produto";
      toast.error(errorMessage);
    }
  };

  const toggleProductAvailability = async (product: Product) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        toast.error("Você precisa estar logado para atualizar produtos");
        return;
      }

      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ available: !product.available })
      });

      const json = await res.json();
      if (!res.ok) {
        console.error('Erro ao atualizar produto (server):', json);
        throw new Error(json?.error || 'Erro ao atualizar produto');
      }

      toast.success(`Produto ${!product.available ? "ativado" : "desativado"}!`);
      loadData();
    } catch (error) {
      toast.error("Erro ao atualizar produto");
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir esta categoria? Produtos associados terão sua categoria removida.")) return;

    try {
      console.log("Iniciando exclusão da categoria (API):", id);

      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        toast.error("Você precisa estar logado para excluir categorias");
        return;
      }

      const res = await fetch(`/api/admin/categories/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      const json = await res.json();
      if (!res.ok) {
        console.error('Erro ao deletar categoria (server):', json);
        toast.error(json?.error || 'Erro ao deletar categoria');
        return;
      }

      console.log('Categoria deletada com sucesso (api):', json);
      // Remover do estado local
      setCategories((prevCategories) => prevCategories.filter((c) => c.id !== id));
      toast.success("Categoria excluída com sucesso!");
    } catch (error: any) {
      console.error("Erro ao excluir categoria:", error);
      const errorMessage = error.message || error.details || "Erro ao excluir categoria";
      toast.error(errorMessage);
    }
  };

  const processChartData = (orders: any[]) => {
    // Agrupar por dia (últimos 30 dias)
    const daysMap = new Map<string, { date: string; sales: number; revenue: number }>();
    const now = new Date();

    // Inicializar últimos 30 dias
    for (let i = 29; i >= 0; i--) {
      const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateStr = date.toISOString().split('T')[0];
      const dateFormatted = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date);
      daysMap.set(dateStr, { date: dateFormatted, sales: 0, revenue: 0 });
    }

    // Processar pedidos
    orders.forEach(order => {
      const orderDate = new Date(order.created_at).toISOString().split('T')[0];
      if (daysMap.has(orderDate)) {
        const dayData = daysMap.get(orderDate)!;
        dayData.sales += 1;
        dayData.revenue += Number(order.total);
      }
    });

    setSalesData(Array.from(daysMap.values()));
    setRevenueData(Array.from(daysMap.values()));
  };

  const processTopProducts = (orders: any[]) => {
    const productMap = new Map<string, { name: string; quantity: number; revenue: number }>();

    orders.forEach(order => {
      if (order.order_items && order.status !== 'cancelled') {
        order.order_items.forEach((item: any) => {
          if (item.products) {
            const productId = item.product_id;
            const productName = item.products.name;
            const quantity = item.quantity;
            const revenue = Number(item.price) * quantity;

            if (productMap.has(productId)) {
              const existing = productMap.get(productId)!;
              existing.quantity += quantity;
              existing.revenue += revenue;
            } else {
              productMap.set(productId, { name: productName, quantity, revenue });
            }
          }
        });
      }
    });

    const topProductsArray = Array.from(productMap.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    setTopProducts(topProductsArray);
  };

  const processPaymentMethods = (orders: any[]) => {
    const methodMap = new Map<string, number>();

    orders.forEach(order => {
      const method = order.payment_method || 'cash';
      const current = methodMap.get(method) || 0;
      methodMap.set(method, current + Number(order.total));
    });

    const methods = Array.from(methodMap.entries()).map(([name, value]) => ({
      name: name === 'pix' ? 'PIX' : name === 'card' ? 'Cartão' : 'Dinheiro',
      value: Number(value),
    }));

    setPaymentMethods(methods);
  };

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    console.log("🔥🔥🔥 FUNÇÃO CHAMADA! 🔥🔥🔥", { orderId, newStatus });
    
    try {
      const currentStatus = orders.find((o) => o.id === orderId)?.status;
      const allowed =
        (currentStatus === "pending" && newStatus === "confirmed") ||
        (currentStatus === "ready" && (newStatus === "delivering" || newStatus === "delivered")) ||
        (currentStatus === "delivering" && newStatus === "delivered");

      if (!allowed) {
        toast.error("Ação não permitida. A cozinha atualiza preparo/pronto.");
        return;
      }

      console.log("🔄 Admin: Iniciando atualização", { orderId, newStatus });
      setUpdatingOrderId(orderId); // Marcar que está atualizando
      
      // Atualizar estado local imediatamente para feedback visual
      setOrders((prevOrders) =>
        prevOrders.map((order) =>
          order.id === orderId ? { ...order, status: newStatus, updated_at: new Date().toISOString() } : order
        )
      );

      const response = await fetch(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(await getAdminAuthHeaders()),
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!response.ok) {
        // Reverter em caso de erro
        setOrders((prevOrders) =>
          prevOrders.map((order) =>
            order.id === orderId ? { ...order, status: order.status } : order
          )
        );
        
        // Tentar obter erro como JSON, fallback para texto
        let errorMessage = "Erro ao atualizar status";
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
        } catch (jsonError) {
          // Se não for JSON, tentar obter como texto
          try {
            const errorText = await response.text();
            console.error("❌ Admin: Resposta de erro (texto):", errorText);
            errorMessage = `Erro ${response.status}: ${response.statusText}`;
          } catch (textError) {
            errorMessage = `Erro ${response.status}: ${response.statusText}`;
          }
        }
        
        throw new Error(errorMessage);
      }

      const result = await response.json();
      console.log("✅ Admin: API respondeu sucesso", result);
      toast.success("Status atualizado!");
      
      // NÃO limpar o flag imediatamente - manter por mais tempo para evitar conflito
      setTimeout(() => {
        setUpdatingOrderId(null);
        console.log("🧹 Admin: Flag de atualização limpo");
      }, 3000); // Aumentado para 3 segundos
      
    } catch (error: any) {
      console.error("❌ Admin: Erro ao atualizar status:", error);
      toast.error(error.message || "Erro ao atualizar status");
      setUpdatingOrderId(null); // Limpar flag em caso de erro
      loadData(); // Recarregar em caso de erro
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!confirm("Tem certeza que deseja excluir este pedido? Esta ação não pode ser desfeita.")) return;

    try {
      // Remover do estado local imediatamente para feedback visual
      setOrders((prevOrders) => prevOrders.filter((o) => o.id !== orderId));

      const response = await fetch(`/api/orders/${orderId}`, {
        method: "DELETE",
        headers: { ...(await getAdminAuthHeaders()) },
      });

      const result = await response.json();

      if (!response.ok) {
        // Se falhar, recarregar os dados para restaurar o estado
        console.error("Erro na resposta:", result);
        loadData();
        throw new Error(result.error || "Erro ao excluir pedido");
      }

      toast.success("Pedido excluído com sucesso!");
      // Aguardar um pouco antes de recarregar para garantir que a exclusão foi processada
      setTimeout(() => {
        loadData();
      }, 500);
    } catch (error: any) {
      console.error("Erro ao excluir pedido:", error);
      toast.error(error.message || "Erro ao excluir pedido. Verifique o console para mais detalhes.");
      // Recarregar dados em caso de erro
      loadData();
    }
  };

  const handleEditOrder = (order: any) => {
    // Abrir modal ou redirecionar para página de edição
    const newCustomerName = prompt("Nome do cliente:", order.customer_name || "");
    if (newCustomerName === null) return;

    const newCustomerPhone = prompt("Telefone:", order.customer_phone || "");
    if (newCustomerPhone === null) return;

    const newCustomerEmail = prompt("Email:", order.customer_email || "");
    if (newCustomerEmail === null) return;

    const newAddress = prompt("Endereço de entrega:", order.delivery_address || "");
    if (newAddress === null) return;

    const newTotal = prompt("Total (R$):", String(order.total));
    if (newTotal === null) return;

    updateOrder(order.id, {
      customer_name: newCustomerName,
      customer_phone: newCustomerPhone,
      customer_email: newCustomerEmail,
      delivery_address: newAddress,
      total: parseFloat(newTotal) || order.total,
    });
  };

  const updateOrder = async (orderId: string, data: any) => {
    try {
      const response = await fetch(`/api/orders/${orderId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(await getAdminAuthHeaders()),
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Erro ao atualizar pedido");
      }

      toast.success("Pedido atualizado com sucesso!");
      loadData();
    } catch (error: any) {
      console.error("Erro ao atualizar pedido:", error);
      toast.error(error.message || "Erro ao atualizar pedido");
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      toast.success("Logout realizado com sucesso!");
      router.push("/admin/login");
    } catch (error: any) {
      toast.error("Erro ao fazer logout");
      console.error(error);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white">
      <Header />
      <div className="container mx-auto px-4 py-4 md:py-8">
        <div className="flex justify-between items-center mb-4 md:mb-8">
          <h1 className="text-2xl md:text-4xl font-bold">Painel Administrativo</h1>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/mesas"
              className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium transition flex items-center gap-2"
              title="Mapa de Mesas"
            >
              <LayoutGrid className="w-4 h-4 md:w-5 md:h-5" />
              <span className="hidden sm:inline">Mesas</span>
            </Link>
            <Link
              href="/admin/cozinha"
              className="bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg font-medium transition flex items-center gap-2"
              title="Monitor de Cozinha"
            >
              <Package className="w-4 h-4 md:w-5 md:h-5" />
              <span className="hidden sm:inline">Cozinha</span>
            </Link>
            <Link
              href="/admin?tab=promotions"
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition flex items-center gap-2"
              title="Configurações"
            >
              <span className="hidden sm:inline">Configurações</span>
              <span className="sm:hidden">⚙️</span>
            </Link>
            <button
              onClick={handleLogout}
              className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium transition flex items-center gap-2"
              title="Sair"
            >
              <LogOut className="w-4 h-4 md:w-5 md:h-5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 md:gap-4 mb-4 md:mb-8 border-b border-gray-800 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0">
          {[
            { id: "dashboard", label: "Dashboard" },
            { id: "products", label: "Produtos" },
            { id: "orders", label: "Pedidos" },
            { id: "categories", label: "Categorias" },
            { id: "promotions", label: "Promoções" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                router.push(`/admin?tab=${tab.id}`);
              }}
              className={`px-3 md:px-6 py-2 md:py-3 font-medium border-b-2 transition whitespace-nowrap flex-shrink-0 ${activeTab === tab.id
                ? "border-primary-yellow text-primary-yellow"
                : "border-transparent text-gray-400 hover:text-white"
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Dashboard */}
        {activeTab === "dashboard" && (
          <div className="space-y-6 md:space-y-8">
            {/* Cards de Métricas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
              <div className="bg-gradient-to-br from-yellow-500/20 to-yellow-600/10 rounded-lg p-4 md:p-6 border border-yellow-500/30">
                <div className="flex items-center justify-between mb-2">
                  <Calendar className="w-5 h-5 md:w-6 md:h-6 text-yellow-400" />
                  <span className="text-xs text-gray-400">Hoje</span>
                </div>
                <p className="text-2xl md:text-3xl font-bold mb-1">{formatCurrency(stats.todayRevenue)}</p>
                <p className="text-sm text-gray-400">{stats.todayOrders} pedido{stats.todayOrders !== 1 ? 's' : ''}</p>
              </div>

              <div className="bg-gradient-to-br from-blue-500/20 to-blue-600/10 rounded-lg p-4 md:p-6 border border-blue-500/30">
                <div className="flex items-center justify-between mb-2">
                  <TrendingUp className="w-5 h-5 md:w-6 md:h-6 text-blue-400" />
                  <span className="text-xs text-gray-400">7 dias</span>
                </div>
                <p className="text-2xl md:text-3xl font-bold mb-1">{formatCurrency(stats.weekRevenue)}</p>
                <p className="text-sm text-gray-400">{stats.weekOrders} pedido{stats.weekOrders !== 1 ? 's' : ''}</p>
              </div>

              <div className="bg-gradient-to-br from-green-500/20 to-green-600/10 rounded-lg p-4 md:p-6 border border-green-500/30">
                <div className="flex items-center justify-between mb-2">
                  <DollarSign className="w-5 h-5 md:w-6 md:h-6 text-green-400" />
                  <span className="text-xs text-gray-400">30 dias</span>
                </div>
                <p className="text-2xl md:text-3xl font-bold mb-1">{formatCurrency(stats.monthRevenue)}</p>
                <p className="text-sm text-gray-400">{stats.monthOrders} pedido{stats.monthOrders !== 1 ? 's' : ''}</p>
              </div>

              <div className="bg-gradient-to-br from-purple-500/20 to-purple-600/10 rounded-lg p-4 md:p-6 border border-purple-500/30">
                <div className="flex items-center justify-between mb-2">
                  <Package className="w-5 h-5 md:w-6 md:h-6 text-purple-400" />
                  <span className="text-xs text-gray-400">Total</span>
                </div>
                <p className="text-2xl md:text-3xl font-bold mb-1">{formatCurrency(stats.totalRevenue)}</p>
                <p className="text-sm text-gray-400">{stats.totalOrders} pedido{stats.totalOrders !== 1 ? 's' : ''}</p>
              </div>
            </div>

            {/* Gráficos */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6 lg:gap-8">
              {/* Gráfico de Vendas por Dia */}
              <div className="bg-gray-900 rounded-lg p-3 md:p-4 lg:p-6 overflow-hidden">
                <h3 className="text-base md:text-lg lg:text-xl font-bold mb-3 md:mb-4 lg:mb-6">Vendas por Dia (últimos 30 dias)</h3>
                {salesData.length > 0 ? (
                  <div className="w-full" style={{ height: '250px', minHeight: '250px' }}>
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                      <LineChart data={salesData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                        <XAxis dataKey="date" stroke="#9CA3AF" fontSize={10} angle={-45} textAnchor="end" height={60} />
                        <YAxis stroke="#9CA3AF" fontSize={10} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#1F2937', border: '1px solid #374151', borderRadius: '8px', fontSize: '12px' }}
                          labelStyle={{ color: '#F3F4F6' }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Line
                          type="monotone"
                          dataKey="sales"
                          name="Pedidos"
                          stroke="#FCD34D"
                          strokeWidth={2}
                          dot={{ fill: '#FCD34D', r: 3 }}
                          activeDot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="w-full h-[250px] flex items-center justify-center text-gray-400">
                    <p>Nenhum dado disponível</p>
                  </div>
                )}
              </div>

              {/* Gráfico de Faturamento por Dia */}
              <div className="bg-gray-900 rounded-lg p-3 md:p-4 lg:p-6 overflow-hidden">
                <h3 className="text-base md:text-lg lg:text-xl font-bold mb-3 md:mb-4 lg:mb-6">Faturamento por Dia (últimos 30 dias)</h3>
                {revenueData.length > 0 ? (
                  <div className="w-full" style={{ height: '250px', minHeight: '250px' }}>
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                      <BarChart data={revenueData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                        <XAxis dataKey="date" stroke="#9CA3AF" fontSize={10} angle={-45} textAnchor="end" height={60} />
                        <YAxis stroke="#9CA3AF" fontSize={10} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#1F2937', border: '1px solid #374151', borderRadius: '8px', fontSize: '12px' }}
                          labelStyle={{ color: '#F3F4F6' }}
                          formatter={(value) => formatCurrency(typeof value === 'number' ? value : 0)}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar
                          dataKey="revenue"
                          name="Faturamento"
                          fill="#3B82F6"
                          radius={[8, 8, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="w-full h-[250px] flex items-center justify-center text-gray-400">
                    <p>Nenhum dado disponível</p>
                  </div>
                )}
              </div>
            </div>

            {/* Gráficos Inferiores */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8">
              {/* Top Produtos */}
              <div className="bg-gray-900 rounded-lg p-4 md:p-6">
                <h3 className="text-lg md:text-xl font-bold mb-4 md:mb-6">Top 5 Produtos Mais Vendidos</h3>
                <div className="space-y-3">
                  {topProducts.length > 0 ? (
                    topProducts.map((product, index) => (
                      <div key={index} className="flex items-center justify-between p-3 bg-gray-800 rounded-lg">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-primary-yellow/20 flex items-center justify-center text-primary-yellow font-bold text-sm">
                            {index + 1}
                          </div>
                          <div>
                            <p className="font-medium text-sm md:text-base">{product.name}</p>
                            <p className="text-xs text-gray-400">{product.quantity} unidade{product.quantity !== 1 ? 's' : ''}</p>
                          </div>
                        </div>
                        <p className="text-primary-yellow font-bold">{formatCurrency(product.revenue)}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-gray-400 text-center py-8">Nenhum produto vendido ainda</p>
                  )}
                </div>
              </div>

              {/* Métodos de Pagamento */}
              <div className="bg-gray-900 rounded-lg p-3 md:p-4 lg:p-6 overflow-hidden">
                <h3 className="text-base md:text-lg lg:text-xl font-bold mb-3 md:mb-4 lg:mb-6">Faturamento por Método de Pagamento</h3>
                {paymentMethods.length > 0 ? (
                  <div className="w-full" style={{ height: '250px', minHeight: '250px' }}>
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                      <PieChart>
                        <Pie
                          data={paymentMethods}
                          cx="50%"
                          cy="50%"
                          labelLine={false}
                          label={({ name, percent }) => `${name}: ${((percent || 0) * 100).toFixed(0)}%`}
                          outerRadius={80}
                          fill="#8884d8"
                          dataKey="value"
                        >
                          {paymentMethods.map((entry, index) => {
                            const colors = ['#FCD34D', '#3B82F6', '#10B981'];
                            return <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />;
                          })}
                        </Pie>
                        <Tooltip
                          contentStyle={{ backgroundColor: '#1F2937', border: '1px solid #374151', borderRadius: '8px', fontSize: '12px' }}
                          labelStyle={{ color: '#F3F4F6' }}
                          formatter={(value) => formatCurrency(typeof value === 'number' ? value : 0)}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-gray-400 text-center py-8">Nenhum dado disponível</p>
                )}
              </div>
            </div>

            {/* Status de Pedidos */}
            <div className="bg-gray-900 rounded-lg p-3 md:p-4 lg:p-6">
              <h3 className="text-base md:text-lg lg:text-xl font-bold mb-3 md:mb-4 lg:mb-6">Status dos Pedidos</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3 md:gap-4">
                {isClient && [
                  { status: 'pending', label: 'Aguardando', color: 'bg-yellow-500', count: orders.filter(o => o.status === 'pending').length },
                  { status: 'confirmed', label: 'Confirmado', color: 'bg-blue-500', count: orders.filter(o => o.status === 'confirmed').length },
                  { status: 'preparing', label: 'Preparando', color: 'bg-orange-500', count: orders.filter(o => o.status === 'preparing').length },
                  { status: 'ready', label: 'Pronto', color: 'bg-green-500', count: orders.filter(o => o.status === 'ready').length },
                  { status: 'delivering', label: 'Entregando', color: 'bg-purple-500', count: orders.filter(o => o.status === 'delivering').length },
                  { status: 'delivered', label: 'Entregue', color: 'bg-green-600', count: orders.filter(o => o.status === 'delivered').length },
                  { status: 'cancelled', label: 'Cancelado', color: 'bg-red-500', count: orders.filter(o => o.status === 'cancelled').length },
                ].map((item) => (
                  <div key={item.status} className="text-center">
                    <div className={`${item.color} w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 lg:w-16 lg:h-16 rounded-full mx-auto mb-2 flex items-center justify-center text-white font-bold text-sm sm:text-base md:text-lg lg:text-2xl`}>
                      {item.count}
                    </div>
                    <p className="text-xs sm:text-sm text-gray-400 break-words">{item.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Produtos */}
        {activeTab === "products" && (
          <div>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4 md:mb-6">
              <h2 className="text-xl md:text-2xl font-bold">Produtos</h2>
              <Link
                href="/admin/products/new"
                className="bg-primary-yellow text-black px-4 py-2 rounded-lg font-bold hover:bg-opacity-90 transition flex items-center gap-2 text-sm md:text-base whitespace-nowrap"
              >
                <Plus className="w-4 h-4 md:w-5 md:h-5" />
                Novo Produto
              </Link>
            </div>

            {/* Loading State */}
            {loadingProducts && (
              <div className="bg-gray-900 rounded-lg p-8 md:p-12 text-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-yellow mx-auto mb-4"></div>
                <p className="text-gray-400">Carregando produtos...</p>
              </div>
            )}

            {/* Error State */}
            {!loadingProducts && productsError && (
              <div className="bg-red-900/20 border border-red-500/50 rounded-lg p-6 md:p-8 text-center">
                <p className="text-red-400 font-semibold mb-4">{productsError}</p>
                <button
                  onClick={() => loadData()}
                  className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded-lg font-medium transition"
                >
                  Tentar Novamente
                </button>
              </div>
            )}

            {/* Empty State */}
            {!loadingProducts && !productsError && products.length === 0 && (
              <div className="bg-gray-900 rounded-lg p-8 md:p-12 text-center">
                <Package className="w-16 h-16 md:w-20 md:h-20 text-gray-600 mx-auto mb-4" />
                <h3 className="text-xl md:text-2xl font-bold mb-2">Nenhum produto cadastrado</h3>
                <p className="text-gray-400 mb-6">Comece adicionando seu primeiro produto ao cardápio</p>
                <Link
                  href="/admin/products/new"
                  className="bg-primary-yellow text-black px-6 py-3 rounded-lg font-bold hover:bg-opacity-90 transition inline-flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  Adicionar Primeiro Produto
                </Link>
              </div>
            )}

            {/* Products Grid */}
            {!loadingProducts && !productsError && products.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
                {products.map((product) => (
                  <div key={product.id} className="bg-gray-900 rounded-lg p-3 md:p-4">
                    <h3 className="text-lg md:text-xl font-bold mb-1 md:mb-2">{product.name}</h3>
                    <p className="text-gray-400 text-xs md:text-sm mb-2 line-clamp-2">{product.description}</p>
                    <p className="text-primary-yellow font-bold mb-1 text-base md:text-lg">
                      {formatCurrency(product.price)}
                    </p>

                    {/* Alerta de Estoque */}
                    <div className="mb-4">
                      {product.track_stock ? (
                        <div className="flex items-center gap-2">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded ${(product.stock_quantity || 0) <= 0
                            ? "bg-red-600 text-white"
                            : (product.stock_quantity || 0) <= (product.low_stock_threshold || 5)
                              ? "bg-orange-500 text-white animate-pulse"
                              : "bg-gray-800 text-gray-400"
                            }`}>
                            Estoque: {product.stock_quantity || 0}
                          </span>
                          {(product.stock_quantity || 0) <= (product.low_stock_threshold || 5) && (
                            <span className="text-[10px] text-orange-400 font-bold uppercase italic">
                              {(product.stock_quantity || 0) <= 0 ? "Esgotado!" : "Baixo Estoque"}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-600 italic">Estoque não rastreado</span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => toggleProductAvailability(product)}
                        className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium ${product.available
                          ? "bg-green-600 hover:bg-green-700"
                          : "bg-gray-700 hover:bg-gray-600"
                          }`}
                      >
                        {product.available ? "Ativo" : "Inativo"}
                      </button>
                      <Link
                        href={`/admin/products/${product.id}/edit`}
                        className="bg-blue-600 hover:bg-blue-700 px-3 py-2 rounded-lg flex items-center justify-center transition"
                        title="Editar produto"
                      >
                        <Edit className="w-4 h-4 md:w-5 md:h-5" />
                        <span className="hidden sm:inline ml-1 text-xs md:text-sm">Editar</span>
                      </Link>
                      <button
                        onClick={() => handleDeleteProduct(product.id)}
                        className="bg-red-600 hover:bg-red-700 px-3 py-2 rounded-lg flex items-center justify-center transition"
                        title="Excluir produto"
                      >
                        <Trash2 className="w-4 h-4 md:w-5 md:h-5" />
                        <span className="hidden sm:inline ml-1 text-xs md:text-sm">Excluir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Pedidos */}
        {activeTab === "orders" && (
          <div>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold">Gerenciamento de Pedidos</h2>
                <p className="text-gray-400 text-sm">Acompanhe a esteira de produção em tempo real</p>
              </div>

              <div className="flex items-center gap-2 bg-gray-900 p-1 rounded-xl border border-gray-800">
                <button
                  onClick={() => setOrderView("board")}
                  className={`px-4 py-2 rounded-lg text-sm font-bold transition ${orderView === "board" ? "bg-primary-yellow text-black" : "text-gray-400 hover:text-white"}`}
                >
                  Esteira Ativa
                </button>
                <button
                  onClick={() => setOrderView("history")}
                  className={`px-4 py-2 rounded-lg text-sm font-bold transition ${orderView === "history" ? "bg-primary-yellow text-black" : "text-gray-400 hover:text-white"}`}
                >
                  Histórico
                </button>
              </div>
            </div>

            {/* Filtros de Tipo */}
            <div className="flex gap-4 mb-8 overflow-x-auto pb-2">
              <button
                onClick={() => setOrderFilter("all")}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-full border-2 transition font-bold whitespace-nowrap ${orderFilter === "all" ? "border-primary-yellow bg-primary-yellow/10 text-primary-yellow" : "border-gray-800 text-gray-400 hover:border-gray-700"}`}
              >
                <LayoutGrid className="w-4 h-4" /> Todos
              </button>
              <button
                onClick={() => setOrderFilter("delivery")}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-full border-2 transition font-bold whitespace-nowrap ${orderFilter === "delivery" ? "border-blue-500 bg-blue-500/10 text-blue-500" : "border-gray-800 text-gray-400 hover:border-gray-700"}`}
              >
                <Bike className="w-4 h-4" /> Delivery
              </button>
              <button
                onClick={() => setOrderFilter("table")}
                className={`flex items-center gap-2 px-6 py-2.5 rounded-full border-2 transition font-bold whitespace-nowrap ${orderFilter === "table" ? "border-green-500 bg-green-500/10 text-green-500" : "border-gray-800 text-gray-400 hover:border-gray-700"}`}
              >
                <Monitor className="w-4 h-4" /> Mesas
              </button>
            </div>

            {orderView === "board" ? (
              /* ESTEIRA KANBAN */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-start">

                {/* 1. NOVOS / PENDENTES */}
                <div className="bg-gray-900/40 rounded-3xl p-4 border border-gray-800/50">
                  <div className="flex items-center justify-between mb-4 px-2">
                    <h3 className="flex items-center gap-2 font-black text-xs uppercase tracking-[0.2em] text-yellow-500">
                      <div className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse" />
                      Novos
                    </h3>
                    <span className="bg-yellow-500/10 text-yellow-500 px-2 py-0.5 rounded-md text-[10px] font-bold">
                      {orders.filter(o => o.status === 'pending' && (orderFilter === 'all' || o.delivery_type === orderFilter)).length}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {orders
                      .filter(o => o.status === 'pending' && (orderFilter === 'all' || (orderFilter === 'table' ? !!o.table_id : o.delivery_type === orderFilter)))
                      .map(order => (
                        <OrderCard
                          key={order.id}
                          order={order}
                          nextStatus="confirmed"
                          nextLabel="Confirmar Pedido"
                          onUpdate={updateOrderStatus}
                          onDelete={handleDeleteOrder}
                        />
                      ))}
                  </div>
                </div>

                {/* 2. EM PREPARO / CONFIRMADOS */}
                <div className="bg-gray-900/40 rounded-3xl p-4 border border-gray-800/50">
                  <div className="flex items-center justify-between mb-4 px-2">
                    <h3 className="flex items-center gap-2 font-black text-xs uppercase tracking-[0.2em] text-blue-500">
                      <div className="w-2 h-2 rounded-full bg-blue-500" />
                      Preparando
                    </h3>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                      Aguardando cozinha
                    </span>
                    <span className="bg-blue-500/10 text-blue-500 px-2 py-0.5 rounded-md text-[10px] font-bold">
                      {orders.filter(o => ['confirmed', 'preparing'].includes(o.status) && (orderFilter === 'all' || o.delivery_type === orderFilter)).length}
                    </span>
                  </div>
                  <div className="space-y-4">
                    {orders
                      .filter(o => ['confirmed', 'preparing'].includes(o.status) && (orderFilter === 'all' || (orderFilter === 'table' ? !!o.table_id : o.delivery_type === orderFilter)))
                      .map(order => (
                        <OrderCard
                          key={order.id}
                          order={order}
                          nextLabel="Aguardando cozinha"
                          onUpdate={updateOrderStatus}
                          onDelete={handleDeleteOrder}
                        />
                      ))}
                  </div>
                </div>

                {/* 3. PRONTOS / AGUARDANDO ENTREGA */}
                <div className="bg-gray-900/40 rounded-3xl p-4 border border-gray-800/50">
                  <div className="flex items-center justify-between mb-4 px-2">
                    <h3 className="flex items-center gap-2 font-black text-xs uppercase tracking-[0.2em] text-green-500">
                      <div className="w-2 h-2 rounded-full bg-green-500" />
                      Prontos
                    </h3>
                    <span className="bg-green-500/10 text-green-500 px-2 py-0.5 rounded-md text-[10px] font-bold">
                      {orders.filter(o => o.status === 'ready' && (orderFilter === 'all' || o.delivery_type === orderFilter)).length}
                    </span>
                  </div>
                  <div className="space-y-4">
                    {orders
                      .filter(o => o.status === 'ready' && (orderFilter === 'all' || (orderFilter === 'table' ? !!o.table_id : o.delivery_type === orderFilter)))
                      .map(order => (
                        <OrderCard
                          key={order.id}
                          order={order}
                          nextStatus={order.delivery_type === 'delivery' ? "delivering" : "delivered"}
                          nextLabel={order.delivery_type === 'delivery' ? "Sair para Entrega" : "Entregar na Mesa"}
                          onUpdate={updateOrderStatus}
                          onDelete={handleDeleteOrder}
                        />
                      ))}
                  </div>
                </div>

                {/* 4. EM TRÂNSITO */}
                <div className="bg-gray-900/40 rounded-3xl p-4 border border-gray-800/50">
                  <div className="flex items-center justify-between mb-4 px-2">
                    <h3 className="flex items-center gap-2 font-black text-xs uppercase tracking-[0.2em] text-purple-500">
                      <div className="w-2 h-2 rounded-full bg-purple-500" />
                      Em Rota
                    </h3>
                    <span className="bg-purple-500/10 text-purple-500 px-2 py-0.5 rounded-md text-[10px] font-bold">
                      {orders.filter(o => o.status === 'delivering' && (orderFilter === 'all' || o.delivery_type === orderFilter)).length}
                    </span>
                  </div>
                  <div className="space-y-4">
                    {orders
                      .filter(o => o.status === 'delivering' && (orderFilter === 'all' || (orderFilter === 'table' ? !!o.table_id : o.delivery_type === orderFilter)))
                      .map(order => (
                        <OrderCard
                          key={order.id}
                          order={order}
                          nextStatus="delivered"
                          nextLabel="Finalizar Pedido"
                          onUpdate={updateOrderStatus}
                          onDelete={handleDeleteOrder}
                        />
                      ))}
                  </div>
                </div>

              </div>
            ) : (
              /* HISTÓRICO SIMPLIFICADO */
              <div className="bg-gray-900 rounded-3xl border border-gray-800 overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-black/50 border-b border-gray-800">
                    <tr>
                      <th className="px-6 py-4 font-bold">Pedido</th>
                      <th className="px-6 py-4 font-bold">Cliente</th>
                      <th className="px-6 py-4 font-bold">Status</th>
                      <th className="px-6 py-4 font-bold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {orders
                      .filter(o => ['delivered', 'cancelled'].includes(o.status) && (orderFilter === 'all' || o.delivery_type === orderFilter))
                      .map(order => (
                        <tr key={order.id} className="hover:bg-white/5 transition">
                          <td className="px-6 py-4 font-black text-gray-400">#{order.id.slice(0, 8)}</td>
                          <td className="px-6 py-4">
                            <p className="font-bold">{order.customer_name}</p>
                            <p className="text-[10px] text-gray-500">{formatDateTime(order.created_at)}</p>
                          </td>
                          <td className="px-6 py-4 uppercase text-[10px] font-black tracking-widest">
                            <span className={order.status === 'cancelled' ? "text-red-500" : "text-green-500"}>
                              {order.status === 'cancelled' ? "Cancelado" : "Entregue"}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right font-black text-primary-yellow">
                            {formatCurrency(order.total)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Categorias */}
        {activeTab === "promotions" && <PromotionsPanel />}

        {activeTab === "categories" && (
          <div>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4 md:mb-6">
              <h2 className="text-xl md:text-2xl font-bold">Categorias</h2>
              <Link
                href="/admin/categories/new"
                className="bg-primary-yellow text-black px-4 py-2 rounded-lg font-bold hover:bg-opacity-90 transition flex items-center gap-2 text-sm md:text-base whitespace-nowrap"
              >
                <Plus className="w-4 h-4 md:w-5 md:h-5" />
                Nova Categoria
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-4">
              {categories.map((category) => (
                <div key={category.id} className="bg-gray-900 rounded-lg p-3 md:p-4 hover:bg-gray-800 transition border border-transparent hover:border-primary-yellow/20">
                  <h3 className="text-base md:text-xl font-bold mb-3">{category.name}</h3>
                  {category.order !== null && (
                    <p className="text-xs text-gray-400 mb-3 font-medium">Ordem: {category.order}</p>
                  )}
                  <div className="flex gap-2">
                    <Link
                      href={`/admin/categories/${category.id}/edit`}
                      className="flex-1 bg-blue-600 hover:bg-blue-700 px-3 py-2 rounded-lg flex items-center justify-center gap-1 text-xs md:text-sm transition"
                      title="Editar categoria"
                    >
                      <Edit className="w-4 h-4" />
                      <span className="hidden sm:inline">Editar</span>
                    </Link>
                    <button
                      onClick={() => handleDeleteCategory(category.id)}
                      className="bg-red-600 hover:bg-red-700 px-3 py-2 rounded-lg flex items-center justify-center gap-1 text-xs md:text-sm transition"
                      title="Excluir categoria"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="hidden sm:inline">Excluir</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// COMPONENTE AUXILIAR PARA CARD DE PEDIDO
function OrderCard({ order, nextStatus, nextLabel, onUpdate, onDelete }: any) {
  const pixPending = order.payment_method === "pix" && order.payment_status === "pending";
  return (
    <div className="bg-black border border-gray-800 rounded-2xl p-4 shadow-xl hover:border-primary-yellow/30 transition group">
      <div className="flex justify-between items-start mb-3">
        <div>
          <h4 className="font-black text-gray-300 text-sm">#{order.id.slice(0, 8)}</h4>
          <span className="text-[10px] text-gray-500 font-medium">{formatTime(order.created_at)}</span>
        </div>
        <div className={`p-2 rounded-lg ${order.delivery_type === 'delivery' ? 'bg-blue-500/10 text-blue-500' : 'bg-green-500/10 text-green-500'}`} title={order.delivery_type}>
          {order.delivery_type === 'delivery' ? <Bike className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
        </div>
      </div>

      <div className="mb-4">
        <p className="font-bold text-base text-white truncate">{order.customer_name}</p>
        {pixPending && (
          <p className="mt-1 inline-block rounded bg-yellow-500/15 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-yellow-400">
            Aguardando Pix — não preparar
          </p>
        )}
        {order.source_channel && (
          <p className="mt-1 text-[10px] uppercase tracking-wider text-gray-500">
            Canal: {order.source_channel === "own" ? "próprio" : order.source_channel}
          </p>
        )}
        <div className="mt-2 space-y-1">
          {order.order_items?.map((item: any, i: number) => (
            <p key={i} className="text-[11px] text-gray-400 flex justify-between">
              <span>{item.quantity}x {item.products?.name}</span>
            </p>
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-gray-800 flex flex-col gap-2">
        <div className="flex justify-between items-center mb-1">
          <span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Total</span>
          <span className="text-primary-yellow font-black">{formatCurrency(order.total)}</span>
        </div>

        {nextStatus && !pixPending ? (
          <button
            onClick={() => onUpdate(order.id, nextStatus)}
            className="w-full bg-primary-yellow text-black py-2.5 rounded-xl font-black text-[11px] uppercase tracking-wider hover:scale-[1.02] transition active:scale-95 flex items-center justify-center gap-2"
          >
            {nextLabel} <ArrowRight className="w-3 h-3" />
          </button>
        ) : (
          <div className="w-full bg-gray-800 text-gray-400 py-2.5 rounded-xl font-black text-[11px] uppercase tracking-wider text-center">
            {pixPending ? "Aguardando pagamento Pix" : nextLabel}
          </div>
        )}

        <WhatsAppStatusButton order={order} className="w-full" />

        <div className="grid grid-cols-1 gap-2 opacity-0 group-hover:opacity-100 transition duration-300">
          <button
            onClick={() => onDelete(order.id)}
            className="bg-red-900/20 text-red-500 py-2 rounded-lg text-[10px] font-bold hover:bg-red-500 hover:text-white transition"
          >
            CANCELAR
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <AuthGuard>
      <Suspense fallback={
        <div className="min-h-screen bg-black text-white">
          <Header />
          <div className="container mx-auto px-4 py-8">
            <div className="text-center">Carregando...</div>
          </div>
        </div>
      }>
        <AdminContent />
      </Suspense>
      
      {/* Acesso Restrito Admin - Final da Página */}
      <div className="fixed bottom-4 right-4 z-50">
        <button
          onClick={() => window.open('/admin', '_blank')}
          className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-2 rounded-lg text-xs font-medium transition flex items-center gap-2 shadow-lg"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          Admin
        </button>
      </div>
    </AuthGuard>
  );
}

