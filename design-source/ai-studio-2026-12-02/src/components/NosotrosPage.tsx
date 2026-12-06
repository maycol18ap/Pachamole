import React from 'react';
import { motion } from 'motion/react';
import { STORY_BLOCKS } from '../data/pachamoleData';

export const NosotrosPage: React.FC = () => {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-12 sm:px-6 md:pt-12">
      <h1 className="font-display text-center text-4xl font-extrabold tracking-tight text-[#133412] uppercase sm:text-5xl">
        HISTORIA
      </h1>

      <div className="mt-10 space-y-14 sm:mt-14 sm:space-y-20">
        {STORY_BLOCKS.map((block, index) => {
          const isRiderBlock = block.id === 'story-5';
          return (
            <motion.article
              key={block.id}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.38, delay: index * 0.04 }}
              className={`grid grid-cols-1 gap-8 md:grid-cols-12 md:gap-12 ${
                isRiderBlock ? 'items-center md:items-start' : 'items-center'
              }`}
            >
              {/* Mascot / Logo Illustration Column */}
              <div className="flex justify-center md:col-span-6">
                <div className={block.flipHorizontal ? '-scale-x-100' : ''}>
                  <img
                    src={block.image}
                    alt={block.alt}
                    className={`w-auto object-contain transition-transform duration-300 hover:scale-[1.03] ${
                      block.isLogo
                        ? 'h-48 sm:h-56 md:h-60'
                        : isRiderBlock
                          ? 'h-72 sm:h-80 md:h-[360px] lg:h-[400px]'
                          : 'h-64 sm:h-72 md:h-80'
                    }`}
                  />
                </div>
              </div>

              {/* Italic Story Copy Column */}
              <div className={`md:col-span-6 ${isRiderBlock ? 'md:pt-4 lg:pt-6' : ''}`}>
                <p className="text-base leading-relaxed italic text-[#133412] sm:text-lg md:text-[18.5px]">
                  {block.text}
                </p>
              </div>
            </motion.article>
          );
        })}
      </div>
    </div>
  );
};
