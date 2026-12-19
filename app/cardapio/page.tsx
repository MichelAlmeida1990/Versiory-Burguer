"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/layout/header";
import { Product, Category, supabase } from "@/lib/supabase";
import Image from "next/image";
import { Plus, Minus } from "lucide-react";
import { useCartStore } from "@/store/cart-store";
import { formatCurrency } from "@/lib/utils";
import toast from "react-hot-toast";
import { ProductCard } from "@/components/products/product-card";
import { MenuSkeleton } from "@/components/ui/menu-skeleton";

export default function CardapioPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const addItem = useCartStore((state) => state.addItem);
  const setTableId = useCartStore((state) => state.setTableId);

  useEffect(() => {
    console.log("🟢 Cardápio: useEffect iniciado");
    // QR de mesa é só cardápio informativo neste lote: sem token
    // assinado, número/UUID da mesa não autoriza pedido. Limpa modo
    // mesa legado persistido para não contaminar checkout futuro.
    const params = new URLSearchParams(window.location.search);
    setTableId(null);
    if (params.get("mesa")) {
      toast("Cardápio da mesa — peça com o garçom ou faça pedido para entrega/retirada.");
    }

    (async () => {
      try {
        console.log("🟢 Cardápio: chamando loadData");
        await loadData();
        console.log("🟢 Cardápio: loadData finalizado");
      } catch (e) {
        console.error("🛑 Cardápio: erro ao executar loadData:", e);
      }
    })();
  }, [setTableId]);

  const loadData = async () => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      setLoading(true);
      console.log("🟢 Cardápio: loadData iniciado");

      // Safety timeout para evitar ficar preso no estado de loading
      timeoutId = setTimeout(() => {
        console.error("Timeout ao carregar cardápio");
        toast.error("Tempo esgotado ao carregar o cardápio. Tente novamente.");
        setLoading(false);
      }, 8000);

      // Carregar categorias (sistema único)
      const { data: categoriesData, error: categoriesError } = await supabase
        .from("categories")
        .select("*")
        .order("order");

      console.log("🟢 Cardápio: categorias carregadas", { length: categoriesData?.length ?? 0, error: categoriesError });

      // Carregar produtos (sistema único)
      const { data: productsData, error: productsError } = await supabase
        .from("products")
        .select("*")
        .eq("available", true) // Apenas produtos ativos
        .order("name");

      console.log("🟢 Cardápio: produtos carregados", { length: productsData?.length ?? 0, sample: productsData?.slice(0,3).map((p:any)=>p.name) });

      // Carregar opções de produtos COM valores
      let productsWithOptions = productsData || [];
      if (productsWithOptions.length > 0) {
        const { data: optionsData, error: optionsError } = await supabase
          .from("product_options")
          .select("*, product_option_values(*)");

        console.log("📋 Opções carregadas:", optionsData?.length || 0, optionsError);

        // Mapear opções para cada produto
        if (optionsData) {
          productsWithOptions = productsWithOptions.map(product => {
            const productOptions = optionsData.filter(opt => opt.product_id === product.id);
            return {
              ...product,
              options: productOptions,
              has_options: productOptions.length > 0
            };
          });

          console.log("📦 Produtos mapeados com opções:", productsWithOptions.length);
        }
      }

      if (categoriesData) setCategories(categoriesData);
      if (productsWithOptions) setProducts(productsWithOptions);
    } catch (error) {
      console.error("Erro ao carregar dados:", error);
      toast.error("Erro ao carregar cardápio");
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setLoading(false);
      console.log("🟢 Cardápio: loadData finalizado (loading=false)");
    }
  };

  const filteredProducts = selectedCategory
    ? products.filter((p) => p.category_id === selectedCategory)
    : products;

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-gray-900">
        <Header />
        <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-8">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-4 sm:mb-6 md:mb-8 text-center text-gray-900">
            Nosso Cardápio
          </h1>
          <MenuSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Header />
      <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-8">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-4 sm:mb-6 md:mb-8 text-center text-gray-900">
          Nosso Cardápio
        </h1>

        {/* Categorias sticky: grudadas abaixo do header ao rolar */}
        <div className="sticky top-16 sm:top-20 z-30 -mx-3 px-3 sm:-mx-4 sm:px-4 bg-white/95 backdrop-blur py-2 mb-4 sm:mb-6 md:mb-8">
          {/* Mobile: Scroll horizontal */}
          <div className="flex flex-nowrap gap-2 overflow-x-auto pb-2 scrollbar-hide -mx-3 px-3 sm:hidden" style={{ WebkitOverflowScrolling: 'touch' }}>
            <button
              onClick={() => setSelectedCategory(null)}
              className={`flex-shrink-0 px-4 py-2.5 text-sm rounded-lg font-medium transition whitespace-nowrap ${selectedCategory === null
                ? "bg-red-600 text-white shadow-md"
                : "bg-gray-200 text-gray-900"
                }`}
            >
              Todos
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                onClick={() => setSelectedCategory(category.id)}
                className={`flex-shrink-0 px-4 py-2.5 text-sm rounded-lg font-medium transition whitespace-nowrap ${selectedCategory === category.id
                  ? "bg-red-600 text-white shadow-md"
                  : "bg-gray-200 text-gray-900"
                  }`}
              >
                {category.name}
              </button>
            ))}
          </div>
          {/* Desktop: Grid centralizado */}
          <div className="hidden sm:flex flex-wrap gap-4 justify-center">
            <button
              onClick={() => setSelectedCategory(null)}
              className={`px-4 md:px-6 py-2 text-base rounded-lg font-medium transition ${selectedCategory === null
                ? "bg-red-600 text-white shadow-md"
                : "bg-gray-200 hover:bg-gray-300 text-gray-900"
                }`}
            >
              Todos
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                onClick={() => setSelectedCategory(category.id)}
                className={`px-4 md:px-6 py-2 text-base rounded-lg font-medium transition ${selectedCategory === category.id
                  ? "bg-red-600 text-white shadow-md"
                  : "bg-gray-200 hover:bg-gray-300 text-gray-900"
                  }`}
              >
                {category.name}
              </button>
            ))}
          </div>
        </div>

        {/* Produtos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 md:gap-6">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
            />
          ))}
        </div>

        {filteredProducts.length === 0 && (
          <div className="text-center py-12 text-gray-600">
            Nenhum produto encontrado nesta categoria.
          </div>
        )}
      </div>
    </div>
  );
}







