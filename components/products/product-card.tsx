"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import Image from "next/image";
import { Plus, Check } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { useCartStore } from "@/store/cart-store";
import { Product, ProductOption, ProductOptionValue, SelectedOption } from "@/lib/supabase";
import { ProductOptionsModal } from "./product-options-modal";
import toast from "react-hot-toast";

interface ProductWithOptions extends Product {
  options?: ProductOption[];
  has_options?: boolean;
}

const TAG_LABELS: Record<string, string> = {
  vegetariano: "Vegetariano",
  vegano: "Vegano",
  "sem-gluten": "Sem glúten",
  "sem-lactose": "Sem lactose",
  picante: "Picante",
};

export function ProductTags({ tags }: { tags?: string[] | null }) {
  const known = (tags || []).filter((t) => TAG_LABELS[t]);
  if (known.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1 mt-1">
      {known.map((tag) => (
        <span
          key={tag}
          className="text-[11px] font-semibold bg-green-50 text-green-700 border border-green-200 rounded-full px-2 py-0.5"
        >
          {TAG_LABELS[tag]}
        </span>
      ))}
    </span>
  );
}

interface ProductCardProps {
  product: ProductWithOptions;
  onAddToCart?: (product: Product, selectedOptions?: SelectedOption[], totalPrice?: number) => void;
}

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const { addItem } = useCartStore();
  // Contador otimista: quantidade deste produto já na sacola (A1)
  const qtyInCart = useCartStore((state) =>
    state.items
      .filter((item) => item.product.id === product.id)
      .reduce((sum, item) => sum + item.quantity, 0)
  );
  const flashAdded = () => {
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 900);
  };

  const handleAddClick = () => {
    console.log("🔘 Clicou no botão adicionar:", product.name);
    console.log("🔍 Tem opções?", product.has_options, "Quantidade:", product.options?.length);

    const hasOptions = product.has_options || (product.options && product.options.length > 0);
    const optionsUnknown = typeof product.options === "undefined";

    if (hasOptions || optionsUnknown) {
      console.log("📋 Abrindo modal de opções");
      setShowOptionsModal(true);
    } else {
      console.log("🛒 Adicionando diretamente ao carrinho");
      try {
        if (onAddToCart) {
          onAddToCart(product as Product);
        } else {
          addItem(product as Product, 1, "");
        }
        flashAdded();
        console.log("✅ Sucesso ao adicionar ao carrinho");
      } catch (error) {
        console.error("❌ Erro ao adicionar ao carrinho:", error);
        toast.error("Erro ao adicionar ao carrinho");
      }
    }
  };

  const handleConfirmOptions = (selectedOptions: SelectedOption[], totalPrice: number) => {
    try {
      if (onAddToCart) {
        onAddToCart(product as Product, selectedOptions, totalPrice);
      } else {
        addItem(product as Product, 1, "", selectedOptions, totalPrice);
      }
      flashAdded();
      setShowOptionsModal(false);
    } catch (error) {
      console.error("Erro ao adicionar ao carrinho com opções:", error);
      toast.error("Erro ao adicionar ao carrinho");
    }
  };

  const handleImageError = () => {
    setImageError(true);
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4 }}
      whileHover={{ y: -5 }}
      className="bg-white rounded-xl overflow-hidden shadow-md hover:shadow-xl transition-all duration-300 border border-gray-100"
    >
      {/* Mobile Layout - Horizontal (como nas imagens) */}
      <div className="md:hidden flex gap-3 p-3">
        {/* Imagem quadrada/arredondada */}
        <div className="relative w-28 h-28 rounded-lg overflow-hidden flex-shrink-0 bg-gray-100">
          {product.image && !imageError ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              sizes="112px"
              className="object-cover"
              unoptimized={true}
              onError={handleImageError}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gray-200 text-gray-500 text-[10px] font-bold uppercase text-center p-2">
              Imagem Indisponível
            </div>
          )}
          {/* Botão de adicionar no canto da imagem (amarelo) */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={handleAddClick}
            className={`press-feedback absolute bottom-1 right-1 w-11 h-11 rounded-full flex items-center justify-center shadow-lg z-10 transition-colors ${justAdded ? "bg-green-500" : "bg-yellow-400 hover:bg-yellow-500"}`}
            aria-label="Adicionar ao carrinho"
          >
            {justAdded ? (
              <Check className="w-5 h-5 text-white" strokeWidth={3} />
            ) : (
              <Plus className="w-5 h-5 text-black font-bold" strokeWidth={3} />
            )}
            {qtyInCart > 0 && (
              <span
                key={qtyInCart}
                className="animate-badge-bounce absolute -top-1.5 -left-1.5 bg-red-600 text-white text-[11px] font-bold rounded-full min-w-5 h-5 px-1 grid place-items-center shadow"
              >
                {qtyInCart}
              </span>
            )}
          </motion.button>
        </div>

        {/* Informações */}
        <div className="flex-1 flex flex-col justify-between min-w-0 py-1">
          <div className="flex-1">
            <h3 className="text-base font-bold text-gray-900 mb-1 line-clamp-1">
              {product.name}
            </h3>
            <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
              {product.description}
            </p>
            <ProductTags tags={product.tags} />
          </div>

          {/* Preço na cor da marca (vermelho), igual nas outras telas */}
          <div className="mt-2">
            <span className="text-xl font-bold text-red-600">
              {formatCurrency(product.price)}
            </span>
          </div>
        </div>
      </div>

      {/* Desktop Layout - Vertical */}
      <div className="hidden md:flex flex-col h-full">
        {/* Imagem */}
        <div className="relative w-full h-48 bg-gray-100">
          {product.image && !imageError ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              className="object-cover"
              unoptimized={true}
              onError={handleImageError}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gray-200 text-gray-500 font-bold uppercase text-center p-4">
              Imagem Indisponível
            </div>
          )}
          {/* Badge de preço */}
          <motion.div
            initial={{ scale: 0 }}
            whileInView={{ scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
            className="absolute top-2 right-2 bg-white text-red-600 px-3 py-1 rounded-full font-bold text-sm shadow-lg"
          >
            {formatCurrency(product.price)}
          </motion.div>
        </div>

        {/* Conteúdo */}
        <div className="p-4 flex-1 flex flex-col">
          <h3 className="text-xl font-bold mb-2 text-gray-900 line-clamp-1">
            {product.name}
          </h3>
          <p className="text-gray-600 text-sm mb-2 line-clamp-2 flex-1">
            {product.description}
          </p>
          <span className="mb-3 block"><ProductTags tags={product.tags} /></span>

          {/* Botão */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={handleAddClick}
            className={`press-feedback w-full text-white px-4 py-3 rounded-lg font-bold transition-colors flex items-center justify-center gap-2 ${justAdded ? "bg-green-600" : "bg-red-600 hover:bg-red-700"}`}
          >
            {justAdded ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
            {justAdded ? "Adicionado!" : qtyInCart > 0 ? `Adicionar (${qtyInCart} na sacola)` : "Adicionar"}
          </motion.button>
        </div>
      </div>

      {/* Modal de Opções - renderizado via portal */}
      <ProductOptionsModal
        product={product}
        isOpen={showOptionsModal}
        onClose={() => setShowOptionsModal(false)}
        onConfirm={handleConfirmOptions}
      />
    </motion.div>
  );
}
