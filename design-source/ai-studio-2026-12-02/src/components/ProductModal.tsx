import React, { useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { motion } from 'motion/react';
import { Product } from '../types';

interface ProductModalProps {
  product: Product;
  promoPrice?: number;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number, overridePrice?: number) => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  product,
  promoPrice,
  onClose,
  onAddToCart,
}) => {
  const [quantity, setQuantity] = useState(1);
  const unitPrice = promoPrice ?? product.price;
  const isAvailable = product.available !== false;

  const handleConfirm = () => {
    if (!isAvailable) return;
    onAddToCart(product, quantity, promoPrice);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-y-auto rounded-[24px] border border-[#EFE2CD] bg-[#FDFBF8] shadow-2xl sm:rounded-[28px]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle del producto"
          className="absolute top-3 right-3 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#133412] shadow-md transition-transform duration-150 hover:scale-105 hover:bg-white focus-visible:outline-2 focus-visible:outline-[#3F843E] sm:top-4 sm:right-4 sm:h-10 sm:w-10"
        >
          <X className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
        </button>

        <div className="flex shrink-0 items-center justify-center bg-[#FAF3E8] p-4 sm:p-6">
          <img
            src={product.image}
            alt={product.alt}
            className="h-36 w-auto max-w-full rounded-2xl object-contain sm:h-48 md:h-52"
          />
        </div>

        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold tracking-widest text-[#3F843E] uppercase">
              {product.category}
            </p>
            <span
              className={`inline-flex items-center justify-center rounded-full px-3 py-0.5 text-[11px] font-bold tracking-wide text-white shadow-xs ${
                isAvailable ? 'bg-[#3F843E]' : 'bg-[#B31C2F]'
              }`}
            >
              {isAvailable ? 'Disponible' : 'Agotado'}
            </span>
          </div>
          <h3
            id="product-modal-title"
            className="font-display mt-0.5 text-2xl font-extrabold tracking-tight text-[#133412] sm:text-3xl"
          >
            {product.name}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#133412]/80 sm:text-base">
            {product.description}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#133412]/10 pt-4">
            <div className="flex items-baseline gap-2">
              <span className="font-display tabular-nums text-2xl font-extrabold text-[#133412] sm:text-3xl">
                {unitPrice * quantity} Bs
              </span>
              {promoPrice && promoPrice < product.price && (
                <span className="tabular-nums text-sm font-semibold text-[#133412]/45 line-through">
                  {product.price * quantity} Bs
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 rounded-full bg-[#B31C2F] px-2.5 py-1 text-white shadow-sm sm:gap-3 sm:px-3">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Disminuir cantidad"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/20 sm:h-8 sm:w-8"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="tabular-nums min-w-[20px] text-center text-base font-bold">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                aria-label="Aumentar cantidad"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/20 sm:h-8 sm:w-8"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={!isAvailable}
            onClick={handleConfirm}
            className={`mt-4 flex w-full items-center justify-center rounded-full px-6 py-3 text-base font-bold shadow-md transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isAvailable
                ? 'cursor-pointer bg-[#B31C2F] text-white hover:bg-[#991526] active:scale-[0.98] focus-visible:outline-[#B31C2F]'
                : 'cursor-not-allowed bg-[#133412]/15 text-[#133412]/50 shadow-none'
            }`}
          >
            <span>{isAvailable ? 'Añadir al carrito' : 'Agotado'}</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
