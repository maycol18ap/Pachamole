import React, { useState } from 'react';
import { Check, SearchX } from 'lucide-react';
import { motion } from 'motion/react';
import { PRODUCTS } from '../data/pachamoleData';
import { Product, ProductCategory } from '../types';

interface MenuPageProps {
  searchQuery: string;
  onClearSearch: () => void;
  onAddToCart: (product: Product) => void;
  onInspectProduct: (product: Product) => void;
}

const SECTIONS: {
  id: ProductCategory;
  title: string;
  colsClass: string;
}[] = [
  {
    id: 'snacks',
    title: 'SNACKS',
    colsClass: 'grid-cols-1 md:grid-cols-2 gap-8 md:gap-12',
  },
  {
    id: 'combos',
    title: 'COMBOS',
    colsClass: 'grid-cols-1 md:grid-cols-2 gap-8 md:gap-12',
  },
  {
    id: 'refrescos',
    title: 'REFRESCOS',
    colsClass: 'grid-cols-1 sm:grid-cols-3 gap-5 md:gap-7',
  },
  {
    id: 'extras',
    title: 'EXTRAS',
    colsClass: 'grid-cols-1 sm:grid-cols-3 gap-5 md:gap-7',
  },
];

export const MenuPage: React.FC<MenuPageProps> = ({
  searchQuery,
  onClearSearch,
  onAddToCart,
  onInspectProduct,
}) => {
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredProducts = normalizedQuery
    ? PRODUCTS.filter(
        (p) =>
          p.name.toLowerCase().includes(normalizedQuery) ||
          p.description.toLowerCase().includes(normalizedQuery) ||
          p.category.toLowerCase().includes(normalizedQuery)
      )
    : PRODUCTS;

  const handleQuickAdd = (product: Product) => {
    onAddToCart(product);
    setRecentlyAddedId(product.id);
    window.setTimeout(() => {
      setRecentlyAddedId((prev) => (prev === product.id ? null : prev));
    }, 1100);
  };

  const scrollToCategory = (id: ProductCategory) => {
    const el = document.getElementById(`menu-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="mx-auto max-w-[840px] px-4 pt-8 pb-12 sm:px-6 md:pt-10">
      <h1 className="sr-only">Menú completo de Pachamole Bolivia</h1>

      {/* Category Jump Bar */}
      <nav
        aria-label="Categorías del menú"
        className="mb-8 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3"
      >
        {SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => scrollToCategory(sec.id)}
            className="cursor-pointer rounded-[10px] border border-[#133412]/40 bg-white px-4 py-1.5 text-xs font-bold tracking-wider text-[#133412] uppercase shadow-xs transition-all duration-200 hover:border-[#3F843E] hover:bg-[#3F843E] hover:text-white focus-visible:outline-2 focus-visible:outline-[#3F843E] sm:text-[13px]"
          >
            {sec.title}
          </button>
        ))}
      </nav>

      {/* Active Search Banner */}
      {normalizedQuery && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#3F843E]/30 bg-[#FCEBD2]/80 px-5 py-3.5 shadow-sm">
          <p className="text-sm font-semibold text-[#133412]">
            Resultados para <span className="font-extrabold">“{searchQuery}”</span>:{' '}
            <span className="tabular-nums">{filteredProducts.length}</span>{' '}
            {filteredProducts.length === 1 ? 'producto' : 'productos'}
          </p>
          <button
            type="button"
            onClick={onClearSearch}
            className="cursor-pointer rounded-lg bg-[#133412] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#3F843E]"
          >
            Ver todo el menú
          </button>
        </div>
      )}

      {/* Empty Search State */}
      {filteredProducts.length === 0 ? (
        <div className="pacha-card-shadow mx-auto my-12 flex max-w-md flex-col items-center rounded-[28px] bg-white p-8 text-center">
          <SearchX className="h-12 w-12 text-[#B31C2F]" />
          <h2 className="font-display mt-3 text-3xl font-extrabold text-[#133412]">
            No encontramos ese plato
          </h2>
          <p className="mt-2 text-sm text-[#133412]/75">
            Intenta buscando tacos, nachos, burritos, quesadillas o refrescos como mocochinchi y horchata.
          </p>
          <button
            type="button"
            onClick={onClearSearch}
            className="mt-5 cursor-pointer rounded-full bg-[#B31C2F] px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#991526]"
          >
            Mostrar menú completo
          </button>
        </div>
      ) : (
        <div className="space-y-16">
          {SECTIONS.map((section) => {
            const sectionProducts = filteredProducts.filter(
              (p) => p.category === section.id
            );
            if (sectionProducts.length === 0) return null;

            const isCompactGrid =
              section.id === 'refrescos' || section.id === 'extras';
            const isSnackPhoto = section.id === 'snacks';

            return (
              <section
                key={section.id}
                id={`menu-${section.id}`}
                aria-labelledby={`heading-${section.id}`}
                className="scroll-mt-24"
              >
                <h2
                  id={`heading-${section.id}`}
                  className="font-display mb-8 text-center text-4xl font-extrabold tracking-tight text-[#133412] uppercase sm:text-[44px]"
                >
                  {section.title}
                </h2>

                <div className={`grid ${section.colsClass}`}>
                  {sectionProducts.map((product, index) => {
                    const isAdded = recentlyAddedId === product.id;
                    const isAvailable = product.available !== false;
                    return (
                      <motion.article
                        key={product.id}
                        initial={{ opacity: 0, y: 16 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{ duration: 0.3, delay: (index % 3) * 0.05 }}
                        className={`pacha-card-shadow pacha-card-shadow-hover relative flex flex-col justify-between overflow-hidden bg-white ${
                          isCompactGrid ? 'rounded-[20px]' : 'rounded-[24px]'
                        }`}
                      >
                        {/* Availability Status Indicator */}
                        <span
                          className={`pointer-events-none absolute z-10 inline-flex items-center justify-center rounded-full font-bold tracking-wide text-white shadow-sm ${
                            isCompactGrid
                              ? 'top-2.5 right-2.5 px-2.5 py-0.5 text-[10px]'
                              : 'top-3 right-3 px-3 py-1 text-[11px]'
                          } ${
                            isAvailable ? 'bg-[#3F843E]' : 'bg-[#B31C2F]'
                          }`}
                        >
                          {isAvailable ? 'Disponible' : 'Agotado'}
                        </span>

                        <div>
                          {/* Product Photo / Illustration */}
                          <button
                            type="button"
                            onClick={() => onInspectProduct(product)}
                            className={`flex w-full cursor-pointer items-center justify-center overflow-hidden focus-visible:outline-2 focus-visible:outline-[#3F843E] ${
                              isCompactGrid
                                ? section.id === 'extras'
                                  ? 'h-28 px-4 pt-3 pb-1 sm:h-32'
                                  : 'h-32 px-4 pt-3 pb-1 sm:h-36'
                                : isSnackPhoto
                                  ? 'h-52 sm:h-56'
                                  : 'h-52 px-5 pt-4 pb-1 sm:h-56'
                            }`}
                            aria-label={`Ver detalle de ${product.name}`}
                          >
                            <img
                              src={product.image}
                              alt={product.alt}
                              className={`h-full w-full transition-transform duration-300 hover:scale-105 ${
                                isSnackPhoto
                                  ? 'object-cover object-center'
                                  : 'object-contain'
                              } ${!isAvailable ? 'opacity-60 grayscale-[30%]' : ''}`}
                            />
                          </button>

                          {/* Product Name & Description */}
                          <div className={isCompactGrid ? 'px-4 pt-1.5' : 'px-6 pt-3.5'}>
                            <button
                              type="button"
                              onClick={() => onInspectProduct(product)}
                              className="cursor-pointer rounded text-left focus-visible:outline-2 focus-visible:outline-[#3F843E]"
                            >
                              <h3
                                className={`font-display leading-tight font-extrabold tracking-tight text-[#133412] uppercase transition-colors hover:text-[#3F843E] ${
                                  isCompactGrid
                                    ? 'text-[22px] sm:text-[24px]'
                                    : 'text-[26px] sm:text-[28px]'
                                }`}
                              >
                                {product.name}
                              </h3>
                            </button>
                            <p
                              className={`mt-1 leading-snug text-[#133412]/80 ${
                                isCompactGrid
                                  ? 'text-[11px] sm:text-xs'
                                  : 'text-xs sm:text-[13px]'
                              }`}
                            >
                              {product.description}
                            </p>
                          </div>
                        </div>

                        {/* Price & Add to Cart CTA Row */}
                        <div
                          className={`flex items-center justify-between gap-2.5 ${
                            isCompactGrid
                              ? 'mt-4 px-4 pb-4'
                              : 'mt-5 px-6 pb-6'
                          }`}
                        >
                          <span
                            className={`font-display tabular-nums shrink-0 font-extrabold text-[#133412] whitespace-nowrap ${
                              isCompactGrid
                                ? 'text-[22px] sm:text-2xl'
                                : 'text-[26px] sm:text-[28px]'
                            }`}
                          >
                            {product.price} Bs
                          </span>

                          <button
                            type="button"
                            disabled={!isAvailable}
                            onClick={() => isAvailable && handleQuickAdd(product)}
                            className={`inline-flex items-center justify-center gap-1.5 rounded-full font-semibold shadow-xs transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 whitespace-nowrap ${
                              isCompactGrid
                                ? 'min-h-[34px] flex-1 max-w-[148px] px-3 py-1.5 text-[11px] sm:text-xs'
                                : 'min-h-[38px] flex-1 max-w-[195px] px-5 py-2 text-xs sm:text-[13px]'
                            } ${
                              !isAvailable
                                ? 'cursor-not-allowed bg-[#133412]/15 text-[#133412]/50 shadow-none'
                                : isAdded
                                  ? 'cursor-pointer bg-[#3F843E] text-white active:scale-95 focus-visible:outline-[#3F843E]'
                                  : 'cursor-pointer bg-[#B31C2F] text-white hover:bg-[#991526] active:scale-95 focus-visible:outline-[#B31C2F]'
                            }`}
                          >
                            {!isAvailable ? (
                              <span>Agotado</span>
                            ) : isAdded ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>¡Añadido!</span>
                              </>
                            ) : (
                              <span>Añadir al carrito</span>
                            )}
                          </button>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
