"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import Image from "next/image";
import { Plus } from "lucide-react";
import { Product, SelectedOption } from "@/lib/supabase";
import { formatCurrency } from "@/lib/utils";
import { ProductOptionsModal } from "./product-options-modal";

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product, selectedOptions?: SelectedOption[], totalPrice?: number) => void;
}

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleAddClick = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setIsModalOpen(true);
  };

  const handleConfirmOptions = (selectedOptions: SelectedOption[], totalPrice: number) => {
    onAddToCart(product, selectedOptions, totalPrice);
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
          {product.image ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              sizes="112px"
              className="object-cover"
              unoptimized={true} // Forçar unoptimized para evitar problemas com Supabase e upstream errors
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.src = '/images/placeholder.png'; // Fallback opcional se existir
                target.style.display = 'none';
                const parent = target.parentElement;
                if (parent && !parent.querySelector('.image-fallback')) {
                  const fallback = document.createElement('div');
                  fallback.className = 'image-fallback w-full h-full flex items-center justify-center bg-gray-200 text-gray-500 text-[10px] font-bold uppercase text-center p-2';
                  fallback.textContent = 'Imagem Indisponível';
                  parent.appendChild(fallback);
                }
              }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">
              Sem imagem
            </div>
          )}
          {/* Botão de adicionar no canto da imagem (amarelo) */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={handleAddClick}
            className="absolute bottom-1 right-1 bg-yellow-400 hover:bg-yellow-500 w-9 h-9 rounded-full flex items-center justify-center shadow-lg z-10"
            aria-label="Adicionar ao carrinho"
          >
            <Plus className="w-5 h-5 text-black font-bold" strokeWidth={3} />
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
          </div>

          {/* Preço em verde */}
          <div className="mt-2">
            <span className="text-xl font-bold text-green-600">
              {formatCurrency(product.price)}
            </span>
          </div>
        </div>
      </div>

      {/* Desktop Layout - Vertical */}
      <div className="hidden md:flex flex-col h-full">
        {/* Imagem */}
        <div className="relative w-full h-48 bg-gray-100">
          {product.image ? (
            <Image
              src={product.image}
              alt={product.name}
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              className="object-cover"
              unoptimized={true}
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.style.display = 'none';
                const parent = target.parentElement;
                if (parent && !parent.querySelector('.image-fallback')) {
                  const fallback = document.createElement('div');
                  fallback.className = 'image-fallback w-full h-full flex items-center justify-center bg-gray-200 text-gray-500 font-bold uppercase text-center p-4';
                  fallback.textContent = 'Imagem Indisponível';
                  parent.appendChild(fallback);
                }
              }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-400">
              Sem imagem
            </div>
          )}
          {/* Badge de preço */}
          <motion.div
            initial={{ scale: 0 }}
            whileInView={{ scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
            className="absolute top-2 right-2 bg-red-600 text-white px-3 py-1 rounded-full font-bold text-sm shadow-lg"
          >
            {formatCurrency(product.price)}
          </motion.div>
        </div>

        {/* Conteúdo */}
        <div className="p-4 flex-1 flex flex-col">
          <h3 className="text-xl font-bold mb-2 text-gray-900 line-clamp-1">
            {product.name}
          </h3>
          <p className="text-gray-600 text-sm mb-4 line-clamp-2 flex-1">
            {product.description}
          </p>

          {/* Botão */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={handleAddClick}
            className="w-full bg-red-600 hover:bg-red-700 text-white px-4 py-3 rounded-lg font-bold transition flex items-center justify-center gap-2"
          >
            <Plus className="w-5 h-5" />
            Adicionar
          </motion.button>
        </div>
      </div>

      {/* Modal de Opções - renderizado via portal */}
      {isModalOpen && (
        <ProductOptionsModal
          product={product}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onConfirm={handleConfirmOptions}
        />
      )}
    </motion.div>
  );
}
