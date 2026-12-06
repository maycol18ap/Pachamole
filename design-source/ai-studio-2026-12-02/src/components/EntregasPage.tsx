import React from 'react';
import { motion } from 'motion/react';
import { DELIVERY_POINTS } from '../data/pachamoleData';

export const EntregasPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-10 sm:px-6 md:pt-12">
      <h1 className="font-display text-center text-4xl font-extrabold tracking-tight text-[#133412] uppercase sm:text-5xl">
        PUNTOS DE ENTREGAS
      </h1>

      {/* 3 Campus Delivery Map Cards */}
      <div className="mt-10 space-y-10">
        {DELIVERY_POINTS.map((point, index) => (
          <motion.article
            key={point.id}
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.35, delay: index * 0.08 }}
            className="relative flex min-h-[340px] flex-col overflow-hidden rounded-[26px] border border-[#3F843E]/70 bg-[#EEF1F5] shadow-[0_12px_32px_rgba(19,52,18,0.1)] md:min-h-[380px] md:flex-row"
          >
            {/* Map Background spanning full card */}
            <div className="absolute inset-0">
              <img
                src={point.mapImage}
                alt={point.alt}
                className="h-full w-full object-cover object-right"
              />
            </div>

            {/* Frosted Glassmorphism Overlay Card on the Left */}
            <div className="apple-glass-card relative z-10 m-3 flex flex-col justify-center rounded-[22px] border-[1.5px] border-[#133412] p-6 shadow-lg sm:m-0 sm:rounded-l-[24px] sm:rounded-r-[26px] sm:p-8 md:w-[44%] md:self-start md:min-h-[290px]">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/gps-01_b38c9050.svg"
                  alt={`Pin de ubicación GPS para ${point.title}`}
                  className="h-9 w-9 shrink-0 object-contain sm:h-10 sm:w-10"
                />
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#133412] sm:text-4xl">
                  {point.title}
                </h2>
              </div>

              <p className="mt-5 text-base leading-relaxed text-[#133412] sm:text-lg">
                {point.addressPrefix}
                <strong className="font-extrabold">{point.addressHighlight}</strong>
              </p>

              <div className="mt-7 flex justify-center sm:justify-start">
                <a
                  href={point.mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#41823D] px-9 py-2.5 text-base font-bold text-white shadow-md transition-all duration-200 hover:scale-[1.03] hover:bg-[#336930] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#133412]"
                >
                  Abrir map
                </a>
              </div>
            </div>

            {/* Spacer for mobile so map stays visible below the frosted panel */}
            <div className="h-44 md:hidden" aria-hidden="true" />
          </motion.article>
        ))}
      </div>

      {/* Bottom Rider Coordination Note */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.35 }}
        className="mx-auto mt-14 flex max-w-3xl flex-col items-center justify-center gap-6 px-4 text-center sm:flex-row sm:gap-10 sm:text-left"
      >
        <img
          src="/assets/aistudio/pacha_cancelado_9fe8f238.svg"
          alt="Mascota chef de Pachamole preparando pedido en la cocina"
          className="-scale-x-100 h-44 w-auto shrink-0 object-contain sm:h-52"
        />
        <p className="text-base leading-relaxed font-medium text-[#133412] sm:text-lg">
          El precio del rider es aparte y se coordinará en whatsapp directo con la cocina
        </p>
      </motion.div>
    </div>
  );
};
