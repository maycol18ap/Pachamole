import React from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { motion } from 'motion/react';
import { CartItem } from '../types';

interface CartModalProps {
  items: CartItem[];
  onClose: () => void;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onProceedToCheckout: () => void;
}

export const CartModal: React.FC<CartModalProps> = ({
  items,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
}) => {
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="apple-glass-backdrop fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-modal-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="apple-glass-modal relative flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border border-white/80 p-4 sm:rounded-[30px] sm:p-6"
      >
        {/* Fixed Top Header Row */}
        <div className="flex shrink-0 items-center gap-3 sm:gap-4">
          <h2
            id="cart-modal-title"
            className="font-display shrink-0 text-2xl font-extrabold tracking-tight text-[#133412] uppercase sm:text-3xl"
          >
            PRODUCTOS
          </h2>
          <div className="h-[2px] flex-1 bg-[#3F843E]" aria-hidden="true" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar tu carrito"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/80 bg-white/75 text-[#133412] shadow-xs transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F843E] sm:h-10 sm:w-10"
          >
            <X className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
          </button>
        </div>

        {/* Scrollable Cart Items Only When Needed */}
        <div className="mt-3.5 min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5 sm:mt-4 sm:space-y-3.5">
          {items.map((item) => {
            const lineTotal = item.product.price * item.quantity;
            return (
              <motion.article
                key={item.product.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="pacha-card-shadow flex items-center justify-between gap-3 rounded-[20px] border border-white/85 bg-white/80 p-3 backdrop-blur-md sm:gap-4 sm:rounded-[24px] sm:p-4"
              >
                {/* Product Image + Details */}
                <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                  <div className="flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/95 p-1.5 shadow-xs sm:h-24 sm:w-32">
                    <img
                      src={item.product.image}
                      alt={item.product.alt}
                      className="h-full w-full object-contain"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="font-display truncate text-xl font-extrabold tracking-tight text-[#133412] uppercase sm:text-2xl">
                      {item.product.name}
                    </h3>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-[#133412]/80 sm:text-sm">
                      {item.product.description}
                    </p>

                    {/* Crimson Quantity Stepper */}
                    <div className="mt-2 inline-flex items-center gap-2.5 rounded-full bg-[#B31C2F] px-2.5 py-0.5 text-white shadow-sm sm:mt-2.5 sm:gap-3.5 sm:px-3 sm:py-1">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.product.id, -1)}
                        aria-label={`Disminuir cantidad de ${item.product.name}`}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/20 sm:h-7 sm:w-7"
                      >
                        <Minus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </button>
                      <span className="tabular-nums min-w-[16px] text-center text-sm font-bold sm:text-base">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.product.id, 1)}
                        aria-label={`Aumentar cantidad de ${item.product.name}`}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/20 sm:h-7 sm:w-7"
                      >
                        <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Line Total & Trash Button */}
                <div className="flex shrink-0 flex-col items-end justify-between gap-2 self-stretch">
                  <span className="font-display tabular-nums text-2xl font-extrabold text-[#133412] sm:text-3xl">
                    {lineTotal} Bs
                  </span>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.product.id)}
                    aria-label={`Eliminar ${item.product.name} del carrito`}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#B31C2F] sm:h-12 sm:w-12 md:h-13 md:w-13"
                  >
                    <img
                      src="/assets/aistudio/basurero_0ac9f2fe.svg"
                      alt="Eliminar producto del carrito"
                      className="h-full w-full -translate-x-[3%] translate-y-[3%] scale-[1.3] object-contain"
                    />
                  </button>
                </div>
              </motion.article>
            );
          })}
        </div>

        {/* Fixed Bottom Summary & Checkout CTA */}
        <div className="mt-4 shrink-0 border-t-2 border-[#3F843E] pt-3.5 sm:mt-5 sm:pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-2xl font-extrabold tracking-tight text-[#133412] uppercase sm:text-3xl">
                TU CARRITO
              </h3>
              <p className="text-xs font-medium text-[#133412]/70 sm:text-sm">
                <span className="tabular-nums">{totalCount}</span>{' '}
                {totalCount === 1 ? 'Artículo en tu pedido' : 'Artículos en tu pedido'}
              </p>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="font-display text-xl font-bold text-[#133412] sm:text-2xl">
                Subtotal
              </span>
              <span className="font-display tabular-nums text-2xl font-extrabold text-[#133412] sm:text-3xl">
                {subtotal} Bs
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onProceedToCheckout}
            className="font-display mt-3.5 w-full cursor-pointer rounded-full bg-[#458B43] px-6 py-3 text-xl font-extrabold tracking-wide text-white uppercase shadow-md transition-all duration-200 hover:bg-[#377335] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#133412] sm:mt-4 sm:py-3.5 sm:text-2xl"
          >
            FINALIZAR PEDIDO
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
