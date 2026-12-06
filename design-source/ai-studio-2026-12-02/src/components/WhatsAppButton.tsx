import React from 'react';
import { SOCIAL_LINKS } from '../data/pachamoleData';

export const WhatsAppButton: React.FC = () => {
  return (
    <a
      href={SOCIAL_LINKS.whatsapp}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chatear por WhatsApp con la cocina de Pachamole"
      title="Pedir o consultar por WhatsApp"
      className="fixed right-4 bottom-4 z-30 block h-14 w-14 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F843E] sm:right-6 sm:bottom-6 sm:h-15 sm:w-15"
    >
      <img
        src="/assets/products/whatsapp_clean.svg"
        alt="Contactar a Pachamole por WhatsApp"
        className="h-full w-full object-contain"
      />
    </a>
  );
};
