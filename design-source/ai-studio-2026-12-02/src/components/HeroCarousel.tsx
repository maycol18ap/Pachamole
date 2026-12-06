import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { HERO_SLIDES, PRODUCTS } from '../data/pachamoleData';
import { Product } from '../types';

interface HeroCarouselProps {
  onSelectSlideProduct: (product: Product, promoPrice?: number) => void;
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({ onSelectSlideProduct }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);

  const totalSlides = HERO_SLIDES.length;
  const currentSlide = HERO_SLIDES[activeIndex];

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % totalSlides);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isPaused, totalSlides]);

  const handlePrev = () => {
    setDirection(-1);
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  };

  const handleNext = () => {
    setDirection(1);
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  };

  const handleAction = () => {
    const prod = PRODUCTS.find((p) => p.id === currentSlide.linkedProductId);
    if (prod) {
      onSelectSlideProduct(prod, currentSlide.promoPrice);
    }
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Promociones destacadas de Pachamole"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="hero-wood-bg relative w-full overflow-hidden shadow-[0_8px_24px_rgba(19,52,18,0.12)]"
    >
      {/* Left & Right Carousel Navigation Arrows (no bottom dots) */}
      <button
        type="button"
        onClick={handlePrev}
        aria-label="Diapositiva anterior"
        className="absolute top-1/2 left-2 z-20 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/30 text-white/95 backdrop-blur-sm transition-all duration-200 hover:scale-110 hover:bg-black/50 focus-visible:outline-2 focus-visible:outline-white sm:left-4 sm:h-11 sm:w-11"
      >
        <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
      </button>

      <button
        type="button"
        onClick={handleNext}
        aria-label="Siguiente diapositiva"
        className="absolute top-1/2 right-2 z-20 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/30 text-white/95 backdrop-blur-sm transition-all duration-200 hover:scale-110 hover:bg-black/50 focus-visible:outline-2 focus-visible:outline-white sm:right-4 sm:h-11 sm:w-11"
      >
        <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" />
      </button>

      <AnimatePresence mode="wait" custom={direction}>
        <motion.div
          key={currentSlide.id}
          custom={direction}
          initial={{ opacity: 0, x: direction * 36 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -36 }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
          className="w-full"
        >
          {currentSlide.bannerImage ? (
            <div className="mx-auto flex max-h-[640px] w-full max-w-[1440px] items-center justify-center overflow-hidden">
              {currentSlide.id === 'slide-pacha-al-paso' ? (
                <div className="relative aspect-[2994/1601] w-full shrink-0">
                  <img
                    src={currentSlide.bannerImage}
                    alt={currentSlide.productAlt}
                    className="block h-full w-full select-none object-fill"
                  />
                  <motion.button
                    type="button"
                    onClick={handleAction}
                    aria-label={`Pedir ${currentSlide.title} por ${currentSlide.priceLabel}`}
                    style={{
                      left: '23.41%',
                      top: '67.96%',
                      width: '19.31%',
                      height: '20.17%',
                      borderRadius: '19.4% / 34.1%',
                    }}
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 1.01 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute z-10 cursor-pointer drop-shadow-[0_12px_24px_rgba(0,0,0,0.48)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                  >
                    <img
                      src="/assets/products/pill_35bs.png"
                      alt=""
                      aria-hidden="true"
                      className="block h-full w-full select-none object-contain"
                    />
                  </motion.button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleAction}
                  aria-label={currentSlide.productAlt}
                  className="relative aspect-[2988/1604] w-full shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#FACC15]"
                >
                  <img
                    src={currentSlide.bannerImage}
                    alt={currentSlide.productAlt}
                    className="block h-full w-full select-none object-fill"
                  />
                </button>
              )}
            </div>
          ) : (
            <div className="bg-gradient-to-r from-[#6D0A0F] via-[#8A0E14] to-[#6D0A0F] py-8">
              <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-5 px-12 md:grid-cols-12">
                <div className="text-center md:col-span-5 md:text-left">
                  <h1 className="font-display text-4xl leading-[0.95] font-extrabold tracking-tight text-[#F7E3B5] sm:text-5xl">
                    {currentSlide.eyebrow}
                  </h1>
                  <p className="font-display mt-1 text-2xl font-bold text-white">
                    {currentSlide.subEyebrow}
                  </p>
                  <p className="font-display text-4xl leading-none font-extrabold text-[#F7E3B5]">
                    {currentSlide.title}
                  </p>
                </div>
                <div className="flex justify-center md:col-span-4">
                  <button
                    type="button"
                    onClick={handleAction}
                    className="cursor-pointer"
                  >
                    <img
                      src={currentSlide.productImage}
                      alt={currentSlide.productAlt}
                      className="h-52 w-auto object-contain"
                    />
                  </button>
                </div>
                <div className="flex justify-center md:col-span-3 md:justify-end">
                  <img
                    src={currentSlide.mascotImage}
                    alt={currentSlide.mascotAlt}
                    className="h-36 w-auto object-contain"
                  />
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
};
