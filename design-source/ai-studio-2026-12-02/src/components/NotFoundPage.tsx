import React from 'react';
import { PageId } from '../types';

interface NotFoundPageProps {
  onNavigate: (page: PageId) => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ onNavigate }) => {
  return (
    <div className="mx-auto flex min-h-[62vh] max-w-2xl flex-col items-center justify-center px-4 py-14 text-center">
      <h1 className="font-display text-5xl font-extrabold tracking-tight text-[#5F5D59] uppercase sm:text-6xl">
        ERROR 404
      </h1>
      <p className="font-display mt-2 text-2xl font-bold text-[#7A7772] sm:text-3xl">
        Estamos solucionando el problema
      </p>

      <img
        src="/assets/aistudio/pacha_error404_2f2baa15.svg"
        alt="Ilustración de error 404 con la mascota de Pachamole mareada"
        className="mt-6 h-60 w-auto object-contain sm:h-72"
      />

      <button
        type="button"
        onClick={() => onNavigate('inicio')}
        className="mt-8 cursor-pointer rounded-full bg-[#3F843E] px-8 py-3 text-base font-bold text-white shadow-md transition-colors hover:bg-[#2f692e]"
      >
        Volver al inicio
      </button>
    </div>
  );
};
