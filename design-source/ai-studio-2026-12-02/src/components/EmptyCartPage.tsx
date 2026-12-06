import React from 'react';
import { motion } from 'motion/react';
import { PageId } from '../types';

interface EmptyCartPageProps {
  onNavigate: (page: PageId) => void;
}

export const EmptyCartPage: React.FC<EmptyCartPageProps> = ({ onNavigate }) => {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-12 sm:px-6 md:pt-10">
      {/* Header Row with Green Divider Line */}
      <div className="flex items-center gap-5">
        <h1 className="font-display shrink-0 text-3xl font-extrabold tracking-tight text-[#133412] uppercase sm:text-4xl">
          PRODUCTOS
        </h1>
        <div className="h-[2px] flex-1 bg-[#3F843E]" aria-hidden="true" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="pacha-card-shadow mx-auto my-10 flex max-w-md flex-col items-center rounded-[28px] border border-[#F2E3CB] bg-[#FDFBF8] p-7 text-center sm:my-12 sm:p-8"
      >
        <img
          src="/assets/aistudio/pacha_pensando_1d7986a7.svg"
          alt="Mascota de Pachamole esperando tu primer pedido"
          className="h-40 w-auto object-contain sm:h-44"
        />
        <h2 className="font-display mt-4 text-3xl font-extrabold text-[#133412]">
          Tu carrito está vacío
        </h2>
        <p className="mt-2 text-sm text-[#133412]/75">
          Agrega tacos, nachos, burritos, quesadillas o combos desde nuestro menú para armar tu pedido.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('menu')}
          className="mt-6 inline-flex cursor-pointer items-center justify-center rounded-full bg-[#B31C2F] px-8 py-3 text-sm font-bold text-white shadow-md transition-colors hover:bg-[#991526]"
        >
          Explorar el Menú
        </button>
      </motion.div>
    </div>
  );
};
