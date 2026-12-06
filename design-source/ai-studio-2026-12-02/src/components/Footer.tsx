import React from 'react';
import { SOCIAL_LINKS } from '../data/pachamoleData';
import { PageId } from '../types';

interface FooterProps {
  onNavigate: (page: PageId) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  return (
    <footer className="apple-glass-bar relative z-20 mt-12 border-t border-white/55 shadow-[0_-8px_30px_rgba(19,52,18,0.06)]">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {/* Main Row */}
        <div className="flex flex-col items-center justify-center gap-6 sm:flex-row sm:gap-12 md:gap-16">
          {/* Logo */}
          <button
            type="button"
            onClick={() => onNavigate('inicio')}
            className="cursor-pointer rounded-xl p-1 transition-transform duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#3F843E]"
            aria-label="Volver al inicio de Pachamole"
          >
            <img
              src="/assets/aistudio/logo_94e8e260.svg"
              alt="Logo Pachamole Bolivia"
              className="h-14 w-auto sm:h-16"
            />
          </button>

          {/* Opening Hours */}
          <div className="text-center text-[#133412]">
            <p className="font-display text-lg font-bold tracking-wide sm:text-xl">
              Horarios de atención
            </p>
            <p className="text-sm font-medium text-[#133412]/85">Fines de semana</p>
            <p className="tabular-nums font-display text-base font-bold tracking-wide text-[#133412]">
              12:00pm-19:00pm
            </p>
          </div>

          {/* Social Links */}
          <div className="flex items-center gap-5">
            <a
              href={SOCIAL_LINKS.tiktok}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Visitar TikTok oficial de Pachamole Bolivia"
              className="flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-200 hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B31C2F]"
            >
              <img
                src="/assets/aistudio/tik_tok_3fbbc4e0.svg"
                alt="Icono TikTok Pachamole"
                className="h-11 w-11 object-contain drop-shadow-sm"
              />
            </a>
            <a
              href={SOCIAL_LINKS.instagram}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Visitar Instagram oficial de Pachamole Bolivia"
              className="flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-200 hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F843E]"
            >
              <img
                src="/assets/aistudio/instagram_99bf4281.svg"
                alt="Icono Instagram Pachamole"
                className="h-11 w-11 object-contain drop-shadow-sm"
              />
            </a>
          </div>
        </div>

        {/* Hairline Divider & Copyright */}
        <div className="mt-6 border-t border-[#133412]/15 pt-4 text-center">
          <p className="text-sm font-medium text-[#133412]/80">
            © 2026 Pachamole-Bolivia
          </p>
        </div>
      </div>
    </footer>
  );
};
