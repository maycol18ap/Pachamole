import React from 'react';
import { Star } from 'lucide-react';
import { motion } from 'motion/react';
import { PRODUCTS } from '../data/pachamoleData';
import { PageId, Product, Review } from '../types';
import { HeroCarousel } from './HeroCarousel';

interface HomePageProps {
  reviews: Review[];
  onNavigate: (page: PageId) => void;
  onInspectProduct: (product: Product, promoPrice?: number) => void;
  onOpenReviewModal: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  reviews,
  onNavigate,
  onInspectProduct,
  onOpenReviewModal,
}) => {
  // Exact order in wireframe Destacados: Nachos Pacha (left), El Originario (right)
  const nachos = PRODUCTS.find((p) => p.id === 'nachos-pacha')!;
  const originario = PRODUCTS.find((p) => p.id === 'el-originario')!;
  const featuredProducts = [nachos, originario];

  return (
    <div>
      {/* 3-Slide Hero Banner Carousel */}
      <HeroCarousel onSelectSlideProduct={onInspectProduct} />

      {/* Destacados Section */}
      <section aria-labelledby="destacados-heading" className="mx-auto max-w-[840px] px-4 pt-12 pb-8 sm:px-6 md:pt-14">
        <h2
          id="destacados-heading"
          className="font-display text-center text-4xl font-extrabold tracking-tight text-[#133412] sm:text-[42px]"
        >
          Destacados
        </h2>

        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-12">
          {featuredProducts.map((product, index) => (
            <motion.article
              key={product.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: index * 0.08 }}
              className="pacha-card-shadow pacha-card-shadow-hover flex flex-col overflow-hidden rounded-[24px] bg-white"
            >
              <button
                type="button"
                onClick={() => onInspectProduct(product)}
                aria-label={`Ver detalle de ${product.name}`}
                className="block h-52 w-full cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-[#3F843E] sm:h-56"
              >
                <img
                  src={product.image}
                  alt={product.alt}
                  className="h-full w-full object-cover object-center transition-transform duration-300 hover:scale-105"
                />
              </button>

              <div className="flex flex-1 flex-col justify-between px-6 pt-3.5 pb-6">
                <div>
                  <h3 className="font-display text-[26px] leading-tight font-extrabold tracking-tight text-[#133412] uppercase sm:text-[28px]">
                    {product.name}
                  </h3>
                  <p className="mt-1 text-xs leading-snug text-[#133412]/80 sm:text-[13px]">
                    {product.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onInspectProduct(product)}
                  className="mt-5 w-full cursor-pointer rounded-full bg-[#B31C2F] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-all duration-200 hover:bg-[#991526] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B31C2F]"
                >
                  Ver producto
                </button>
              </div>
            </motion.article>
          ))}
        </div>
      </section>

      {/* Noticias / ¡ESTAMOS EN EXAMENES! Announcement Card */}
      <section aria-labelledby="anuncio-heading" className="mx-auto max-w-4xl px-4 py-12 sm:px-6 md:py-16">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.4 }}
          className="relative mx-auto rounded-[28px] bg-[#FCEBD2]/90 px-6 py-12 text-center shadow-[0_14px_34px_rgba(19,52,18,0.12)] sm:px-14 sm:py-14"
        >
          {/* Left Mascot overlapping edge */}
          <img
            src="/assets/aistudio/pacha_pensando_1d7986a7.svg"
            alt="Mascota de Pachamole pensando en época de exámenes"
            className="mx-auto mb-4 h-36 w-auto object-contain md:absolute md:-bottom-10 md:-left-10 md:mb-0 md:h-52 lg:-left-14 lg:h-56"
          />

          <h2
            id="anuncio-heading"
            className="font-sans text-3xl font-extrabold tracking-wide text-[#B31C2F] uppercase sm:text-4xl md:text-[42px]"
          >
            ¡ESTAMOS EN EXAMENES!
          </h2>
          <p className="mt-4 text-lg font-medium text-[#133412] sm:text-2xl">
            Cambiamos el sartén por los apuntes
            <br />
            Volvemos pronto con todo el sabor
          </p>

          {/* Right Mascot overlapping edge */}
          <img
            src="/assets/aistudio/pacha_cancelado_9fe8f238.svg"
            alt="Mascota de Pachamole cocinando en sartén"
            className="mx-auto mt-4 h-32 w-auto object-contain md:absolute md:-right-8 md:-bottom-8 md:mt-0 md:h-44 lg:-right-12 lg:h-48"
          />
        </motion.div>
      </section>

      {/* Rider Promotional Strip */}
      <section aria-label="Envío rápido universitario" className="my-6 w-full bg-white/95 py-6 shadow-[0_6px_28px_rgba(19,52,18,0.08)] sm:py-8">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-center gap-6 px-4 sm:flex-row sm:gap-10 sm:px-6">
          <img
            src="/assets/aistudio/pacha_rider_531ca503.svg"
            alt="Mascota repartidora de Pachamole llevando comida rápida en hoja verde"
            className="h-44 w-auto object-contain sm:h-52 md:h-56"
          />
          <button
            type="button"
            onClick={() => onNavigate('menu')}
            className="group cursor-pointer text-center sm:text-left focus-visible:outline-2 focus-visible:outline-[#3F843E] rounded-2xl p-2"
          >
            <p className="text-3xl font-normal tracking-tight text-[#3F843E] sm:text-4xl lg:text-[42px]">
              Tu antojo favorito,
            </p>
            <p className="font-display mt-1 text-4xl leading-none font-extrabold tracking-tight sm:text-5xl lg:text-[54px]">
              <span className="text-[#3F843E]">a un </span>
              <span className="text-[#B31C2F] transition-colors group-hover:underline">
                clic de distancia.
              </span>
            </p>
          </button>
        </div>
      </section>

      {/* Reseñas Section */}
      <section aria-labelledby="resenas-heading" className="mx-auto max-w-5xl px-4 pt-12 pb-6 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2
              id="resenas-heading"
              className="font-display text-4xl font-extrabold tracking-tight text-[#133412]"
            >
              Reseñas
            </h2>
            <p className="mt-1 text-base text-[#133412]/80">
              Lo que dicen los clientes de Pachamole sobre el sabor y la experiencia
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenReviewModal}
            className="shrink-0 cursor-pointer rounded-xl border border-[#3F843E]/70 bg-white/80 px-5 py-2.5 text-sm font-bold text-[#133412] shadow-sm transition-all duration-200 hover:bg-[#3F843E] hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-[#3F843E]"
          >
            + Escribir reseña
          </button>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-3">
          {reviews.map((review, idx) => {
            const initial = review.author.trim().charAt(0).toUpperCase() || 'P';
            return (
              <motion.article
                key={review.id}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.3, delay: (idx % 3) * 0.06 }}
                className="flex flex-col justify-between rounded-2xl bg-[#FCEBD2]/85 p-6 shadow-[0_8px_24px_rgba(19,52,18,0.08)]"
              >
                <div>
                  <div
                    className="flex items-center gap-1"
                    aria-label={`Calificación de ${review.rating} de 5 estrellas`}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`h-4 w-4 ${
                          star <= review.rating
                            ? 'fill-[#133412] text-[#133412]'
                            : 'fill-transparent text-[#133412]/30'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-4 text-sm leading-relaxed font-medium text-[#133412]">
                    {review.comment}
                  </p>
                </div>

                <div className="mt-6 flex items-center gap-3">
                  <div
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#133412] text-xs font-bold text-white"
                  >
                    {initial}
                  </div>
                  <span className="text-xs font-bold text-[#133412]/90">
                    {review.author}
                  </span>
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
