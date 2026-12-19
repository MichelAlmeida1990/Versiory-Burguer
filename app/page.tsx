"use client";

import { useEffect, useState, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { Search, Bike, Store, MessageCircle, Star, Clock, RotateCcw, ShoppingBag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useStoreSettings } from "@/lib/store-settings";
import { etaLabel } from "@/lib/retention";
import { buildWhatsAppLink } from "@/lib/whatsapp-notify";
import { getLastOrder, cartAgeHours, isStaleCart, type LastOrder } from "@/lib/last-order";
import { Header } from "@/components/layout/header";
import { Product, Category, supabase } from "@/lib/supabase";
import { useCartStore } from "@/store/cart-store";
import { formatCurrency } from "@/lib/utils";
import { DELIVERY_FEE_CENTS } from "@/lib/order-pricing";
import toast from "react-hot-toast";
import { StaggerGrid } from "@/components/animations/stagger-grid";
import { StaggerItem } from "@/components/animations/stagger-item";
import { ProductCard } from "@/components/products/product-card";
import { MenuSkeleton } from "@/components/ui/menu-skeleton";
import { DeliveryToggle } from "@/components/cart/delivery-toggle";
import { Flame } from "lucide-react";

// Home = página da loja (delivery), não landing do sistema.
// A landing B2B vive em /para-restaurantes.
// Dados exibidos são só os reais: taxa de entrega vem da mesma constante
// que o servidor cobra (lib/order-pricing). Status/horário/tempo/mínimo
// entram quando houver dado cadastrado (PRs seguintes) — nada inventado.

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export default function Home() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [popularIds, setPopularIds] = useState<string[]>([]);
  const [rating, setRating] = useState<{ average: number | null; count: number }>({ average: null, count: 0 });
  const [lastOrder, setLastOrder] = useState<LastOrder | null>(null);
  const [staleCart, setStaleCart] = useState(false);
  const addItem = useCartStore((state) => state.addItem);
  const cartItems = useCartStore((state) => state.items);
  const clearCart = useCartStore((state) => state.clearCart);
  const router = useRouter();
  const storeSettings = useStoreSettings();
  const eta = etaLabel(storeSettings.etaMinMinutes, storeSettings.etaMaxMinutes);
  // Sem WhatsApp cadastrado da loja, o botão some — nenhum número
  // hardcoded/fallback é exibido como se fosse da loja.
  const storeWhatsApp = buildWhatsAppLink(
    storeSettings.whatsappNumber,
    "Olá! Quero fazer um pedido."
  );

  useEffect(() => {
    loadData();
    fetch("/api/store/rating")
      .then((r) => r.json())
      .then((d) => setRating({ average: d.average ?? null, count: d.count ?? 0 }))
      .catch(() => {});
    setLastOrder(getLastOrder());
    fetch("/api/products/popular")
      .then((r) => r.json())
      .then((d) => setPopularIds((d.popular || []).map((x: any) => x.product_id)))
      .catch(() => {});
  }, []);

  const loadData = async () => {
    try {
      const { data: categoriesData, error: categoriesError } = await supabase
        .from("categories")
        .select("*")
        .order("order");

      if (categoriesError) {
        console.error("Erro ao carregar categorias:", categoriesError);
        toast.error("Erro ao carregar categorias");
        return;
      }
      if (!categoriesData || categoriesData.length === 0) {
        toast.error("Nenhuma categoria encontrada");
        return;
      }
      setCategories(categoriesData);

      const { data: productsData, error: productsError } = await supabase
        .from("products")
        .select("*")
        .eq("available", true)
        .order("name");

      if (productsError) {
        console.error("Erro ao carregar produtos:", productsError);
        toast.error("Erro ao carregar produtos");
        return;
      }
      if (!productsData || productsData.length === 0) {
        setProducts([]);
        return;
      }
      const categoryIds = new Set(categoriesData.map((c) => c.id));
      setProducts(productsData.filter((p) => p.category_id && categoryIds.has(p.category_id)));
    } catch (error) {
      console.error("Erro ao carregar dados:", error);
      toast.error("Erro ao carregar cardápio");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const count = cartItems.reduce((n, i) => n + i.quantity, 0);
    setStaleCart(isStaleCart(count, cartAgeHours()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reorder = () => {
    if (!lastOrder) return;
    const byId = new Map(products.map((pr) => [pr.id, pr]));
    const available = lastOrder.items.filter((i) => byId.has(i.product_id));
    if (available.length === 0) {
      toast.error("Os itens do último pedido não estão mais no cardápio");
      return;
    }
    clearCart();
    for (const item of available) {
      addItem(byId.get(item.product_id)!, item.quantity);
    }
    if (available.length < lastOrder.items.length) {
      toast("Alguns itens saíram do cardápio e ficaram de fora");
    }
    toast.success("Sacola recomposta! Confira e finalize.");
    router.push("/carrinho");
  };

  const searching = search.trim().length > 0;
  const searchResults = useMemo(() => {
    if (!searching) return [];
    const term = normalize(search.trim());
    return products.filter(
      (p) =>
        normalize(p.name).includes(term) ||
        normalize(p.description || "").includes(term)
    );
  }, [products, search, searching]);

  const handleAddToCart = (product: Product, selectedOptions?: any[], totalPrice?: number) => {
    addItem(product, 1, undefined, selectedOptions, totalPrice);
    toast.success(`${product.name} adicionado ao carrinho!`);
  };

  const scrollToCategory = (categoryId: string) => {
    document
      .getElementById(`categoria-${categoryId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-screen bg-white">
      <Header />

      {/* Capa da loja: faixa, não tela cheia */}
      <section className="relative h-[180px] sm:h-[280px] overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/images/banners/banner.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
      </section>

      {/* Bloco da loja */}
      <section className="px-4">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end gap-3 sm:gap-4 -mt-10 sm:-mt-14 relative z-10">
            <Image
              src="/images/produtos/logo.jpg"
              alt="Versiory Eats"
              width={88}
              height={88}
              className="w-[72px] h-[72px] sm:w-[88px] sm:h-[88px] rounded-2xl object-contain bg-white shadow-lg ring-1 ring-black/5"
            />
            <div className="min-w-0 rounded-2xl bg-white/95 px-4 py-2 shadow-lg ring-1 ring-black/5 backdrop-blur">
              <h1 className="text-2xl sm:text-4xl font-bold text-gray-900 truncate">
                Versiory Eats
              </h1>
              <p className="text-sm sm:text-base text-gray-600">
                Hambúrgueres artesanais e muito mais
              </p>
            </div>
          </div>

          {/* Linha de entrega: só dado real (taxa = constante do servidor) */}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm sm:text-base text-gray-700">
            <span className="inline-flex items-center gap-1.5">
              <Bike className="w-5 h-5 text-red-600" />
              Entrega {formatCurrency(DELIVERY_FEE_CENTS / 100)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Store className="w-5 h-5 text-red-600" />
              Retirada no local
            </span>
            {eta && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-5 h-5 text-red-600" />
                {eta}
              </span>
            )}
            {rating.average !== null && rating.count > 0 && (
              <span className="inline-flex items-center gap-1.5" aria-label={`Nota ${rating.average} de 5 em ${rating.count} avaliações`}>
                <Star className="w-5 h-5 text-yellow-500 fill-yellow-500" />
                {rating.average.toFixed(1).replace(".", ",")}
                <span className="text-gray-500">({rating.count})</span>
              </span>
            )}
            {storeWhatsApp && (
            <a
              href={storeWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-green-700 hover:text-green-800 min-h-[44px]"
            >
              <MessageCircle className="w-5 h-5" />
              Falar com a loja
            </a>
            )}
          </div>

          {staleCart && cartItems.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-yellow-300 bg-yellow-50 px-4 py-3" role="status">
              <ShoppingBag className="w-5 h-5 text-yellow-700" />
              <p className="text-sm text-yellow-900 flex-1 min-w-48">
                Você deixou itens na sacola. Quer continuar de onde parou?
              </p>
              <button
                onClick={() => router.push("/carrinho")}
                className="min-h-[44px] px-4 rounded-xl bg-yellow-400 hover:bg-yellow-500 text-black text-sm font-bold transition"
              >
                Ver sacola
              </button>
              <button
                onClick={() => { clearCart(); setStaleCart(false); }}
                className="min-h-[44px] px-3 text-sm font-medium text-yellow-900 underline"
              >
                Esvaziar
              </button>
            </div>
          )}

          {lastOrder && !searching && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3">
              <RotateCcw className="w-5 h-5 text-red-600" />
              <div className="flex-1 min-w-48">
                <p className="font-bold text-gray-900 text-sm sm:text-base">Peça de novo</p>
                <p className="text-sm text-gray-600 truncate">
                  {lastOrder.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}
                </p>
              </div>
              <button
                onClick={reorder}
                className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition"
              >
                Repetir pedido
              </button>
            </div>
          )}

          <DeliveryToggle className="mt-3 max-w-sm" />

          {/* Busca no cardápio */}
          <div className="relative mt-2">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar no cardápio"
              aria-label="Buscar no cardápio"
              className="w-full h-12 rounded-xl border border-gray-200 bg-gray-50 pl-12 pr-4 text-base text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white"
            />
          </div>
        </div>
      </section>

      {/* Cardápio */}
      <section id="cardapio" className="px-4 pb-16">
        <div className="max-w-7xl mx-auto">
          {!searching && (
            <div className="sticky top-16 sm:top-20 z-30 -mx-4 px-4 bg-white/95 backdrop-blur py-3">
              <div className="flex flex-nowrap sm:flex-wrap gap-2 sm:gap-3 overflow-x-auto scrollbar-hide">
                {categories.map((category) => (
                  <button
                    key={category.id}
                    onClick={() => scrollToCategory(category.id)}
                    className="flex-shrink-0 whitespace-nowrap min-h-[44px] px-4 sm:px-5 rounded-full font-medium bg-gray-100 text-gray-700 hover:bg-red-600 hover:text-white transition"
                  >
                    {category.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <MenuSkeleton />
          ) : searching ? (
            <div className="pt-6">
              <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4">
                {searchResults.length}{" "}
                {searchResults.length === 1 ? "resultado" : "resultados"} para
                &quot;{search.trim()}&quot;
              </h2>
              {searchResults.length > 0 ? (
                <StaggerGrid className="flex flex-col md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                  {searchResults.map((product) => (
                    <StaggerItem key={product.id}>
                      <ProductCard product={product} onAddToCart={handleAddToCart} />
                    </StaggerItem>
                  ))}
                </StaggerGrid>
              ) : (
                <div className="text-center py-12 text-gray-400">
                  <p className="text-xl mb-4">Nada encontrado com esse nome.</p>
                  <button
                    onClick={() => setSearch("")}
                    className="text-red-600 hover:text-red-700 font-medium underline min-h-[44px]"
                  >
                    Limpar busca
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {(() => {
                const byId = new Map(products.map((pr) => [pr.id, pr]));
                const fromOrders = popularIds.map((id) => byId.get(id)).filter(Boolean) as Product[];
                const featured = products.filter((pr) => pr.featured);
                const top = (fromOrders.length >= 3 ? fromOrders : featured).slice(0, 6);
                if (top.length === 0) return null;
                return (
                  <div className="pt-8">
                    <h2 className="text-xl sm:text-3xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                      <Flame className="w-6 h-6 text-red-600" /> Mais pedidos
                    </h2>
                    <StaggerGrid className="flex flex-col md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                      {top.map((product) => (
                        <StaggerItem key={product.id}>
                          <ProductCard product={product} onAddToCart={handleAddToCart} />
                        </StaggerItem>
                      ))}
                    </StaggerGrid>
                  </div>
                );
              })()}
            {categories.map((category) => {
              const categoryProducts = products.filter(
                (p) => p.category_id === category.id
              );
              if (categoryProducts.length === 0) return null;
              return (
                <div
                  key={category.id}
                  id={`categoria-${category.id}`}
                  className="pt-8 scroll-mt-36 sm:scroll-mt-44"
                >
                  <h2 className="text-xl sm:text-3xl font-bold text-gray-900 mb-4">
                    {category.name}
                  </h2>
                  <StaggerGrid className="flex flex-col md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                    {categoryProducts.map((product) => (
                      <StaggerItem key={product.id}>
                        <ProductCard product={product} onAddToCart={handleAddToCart} />
                      </StaggerItem>
                    ))}
                  </StaggerGrid>
                </div>
              );
            })}
            </>
          )}
        </div>
      </section>

      {/* Rodapé da loja */}
      <footer className="border-t border-gray-100 bg-gray-50 px-4 py-10 pb-28 sm:pb-10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="font-bold text-gray-900">Versiory Eats</p>
            <p className="text-sm text-gray-600 mt-1">
              Pix online no canal próprio, ou cartão/dinheiro na entrega.
            </p>
            {storeWhatsApp && (
            <a
              href={storeWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 hover:text-green-800 mt-2 min-h-[44px]"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp da loja
            </a>
            )}
          </div>
          <p className="text-xs text-gray-500">
            Powered by{" "}
            <Link href="/para-restaurantes" className="font-semibold text-red-600 hover:text-red-700">
              Versiory Eats
            </Link>{" "}
            — tenha sua loja online também
          </p>
        </div>
      </footer>
    </div>
  );
}
