import React, { useState } from 'react';
import { Menu, Search, X } from 'lucide-react';
import { PageId } from '../types';

interface HeaderProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  cartCount: number;
  isCartOpen: boolean;
  onOpenCart: () => void;
}

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'menu', label: 'Menú' },
  { id: 'entregas', label: 'Entregas' },
  { id: 'nosotros', label: 'Nosotros' },
];

export const Header: React.FC<HeaderProps> = ({
  currentPage,
  onNavigate,
  searchQuery,
  onSearchChange,
  cartCount,
  isCartOpen,
  onOpenCart,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (page: PageId) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  const handleSearchInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onSearchChange(val);
    if (val.trim().length > 0 && currentPage !== 'menu') {
      onNavigate('menu');
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate('menu');
    setMobileMenuOpen(false);
  };

  return (
    <header className="apple-glass-bar sticky top-0 z-40 border-b border-white/50 shadow-[0_6px_28px_rgba(19,52,18,0.08)] transition-all duration-200">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:gap-8 lg:px-8">
        {/* Brand Logo */}
        <button
          type="button"
          onClick={() => handleNavClick('inicio')}
          className="flex shrink-0 items-center rounded-xl p-0.5 transition-transform duration-200 hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F843E]"
          aria-label="Ir a la página de inicio de Pachamole"
        >
          <img
            src="/assets/aistudio/logo_94e8e260.svg"
            alt="Logotipo Pachamole Bolivia"
            className="h-12 w-auto sm:h-14 md:h-16"
          />
        </button>

        {/* Desktop & Tablet Navigation */}
        <nav
          aria-label="Navegación principal"
          className="hidden items-center gap-6 md:flex lg:gap-8"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`font-display relative cursor-pointer whitespace-nowrap shrink-0 py-1 text-[20px] font-bold tracking-normal transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3F843E] lg:text-[22px] ${
                  isActive
                    ? 'text-[#133412]'
                    : 'text-[#133412]/85 hover:text-[#3F843E]'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute right-0 -bottom-0.5 left-0 h-[2.5px] rounded-full bg-[#3F843E] transition-transform duration-200 origin-center ${
                    isActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Search + Cart + Mobile Menu Trigger */}
        <div className="flex items-center gap-3 sm:gap-4">
          <form
            onSubmit={handleSearchSubmit}
            className="relative hidden w-48 sm:block md:w-64 lg:w-80"
            role="search"
          >
            <input
              type="search"
              value={searchQuery}
              onChange={handleSearchInput}
              placeholder="Buscar..."
              aria-label="Buscar productos del menú"
              className="font-sans w-full rounded-full border border-[#E5D5B8]/60 bg-white py-2 pr-10 pl-5 text-sm font-normal text-[#133412] placeholder-[#9E978B] shadow-xs transition-all duration-200 focus:border-[#3F843E] focus:outline-none focus:ring-2 focus:ring-[#3F843E]/25"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute top-1/2 right-8 -translate-y-1/2 rounded-full p-1 text-[#133412]/60 hover:text-[#B31C2F]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <button
              type="submit"
              aria-label="Ejecutar búsqueda"
              className="absolute top-1/2 right-3 -translate-y-1/2 text-[#133412]/75 transition-colors hover:text-[#3F843E]"
            >
              <Search className="h-4 w-4" />
            </button>
          </form>

          {/* Cart Button */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenCart();
            }}
            aria-label={`Ver carrito de compras (${cartCount} artículos)`}
            aria-expanded={isCartOpen}
            className={`relative flex h-13 w-13 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all duration-200 hover:scale-105 hover:bg-[#3F843E]/15 active:scale-95 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#3F843E]/40 sm:h-15 sm:w-15 ${
              isCartOpen || currentPage === 'carrito'
                ? 'bg-[#3F843E]/20'
                : ''
            }`}
          >
            <img
              src="/assets/aistudio/icono_compra_0e49ad4f.svg"
              alt="Icono carrito de compras Pachamole"
              className="h-11 w-11 object-contain sm:h-13 sm:w-13"
            />
            {cartCount > 0 && (
              <span className="tabular-nums absolute top-0.5 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B31C2F] px-1.5 text-[11px] font-bold text-white shadow-sm">
                {cartCount}
              </span>
            )}
          </button>

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#133412]/15 bg-white/60 text-[#133412] transition-colors hover:bg-white md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Collapsible Panel */}
      {mobileMenuOpen && (
        <div className="border-t border-white/40 bg-[#FCEBD2]/90 px-4 pt-3 pb-4 backdrop-blur-xl md:hidden">
          <form onSubmit={handleSearchSubmit} className="relative mb-3" role="search">
            <input
              type="search"
              value={searchQuery}
              onChange={handleSearchInput}
              placeholder="Buscar tacos, nachos, combos..."
              aria-label="Buscar productos del menú"
              className="font-sans w-full rounded-full border border-[#E5D5B8] bg-white py-2.5 pr-10 pl-4 text-sm font-normal text-[#133412] placeholder-[#9E978B] focus:border-[#3F843E] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Buscar"
              className="absolute top-1/2 right-3.5 -translate-y-1/2 text-[#133412]/75"
            >
              <Search className="h-4 w-4" />
            </button>
          </form>

          <nav aria-label="Navegación móvil" className="grid grid-cols-2 gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`font-display flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-lg font-bold tracking-wide transition-colors ${
                    isActive
                      ? 'bg-[#3F843E] text-white shadow-sm'
                      : 'bg-white/75 text-[#133412] hover:bg-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
};
