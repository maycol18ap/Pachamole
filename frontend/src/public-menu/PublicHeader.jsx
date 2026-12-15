import { useRef, useState } from 'react'
import cartIcon from '../assets/icono_carrito.svg'
import logoPachamole from '../assets/logo_pachamole.svg'
import { ABOUT_HASH, CART_HASH, DELIVERIES_HASH, HOME_HASH, MENU_HASH, TRACK_ORDER_HASH } from '../public-navigation.js'

function HeaderSearch({ placeholder, searchQuery, onSearchChange, onSearchSubmit }) {
  return (
    <form
      className="public-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        window.location.hash = MENU_HASH
        onSearchSubmit?.()
      }}
    >
      <input
        type="search"
        aria-label="Buscar productos del menú"
        placeholder={placeholder}
        value={searchQuery}
        onChange={(event) => onSearchChange(event.target.value)}
      />
      <button type="submit" aria-label="Buscar">
        <span className="public-search-icon" aria-hidden="true" />
      </button>
    </form>
  )
}

export default function PublicHeader({
  isHome, isMenu, isDeliveries, isAbout, isTrackOrder, isCart, cart, searchQuery, onSearchChange, onHomeClick,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const menuToggle = useRef(null)
  const searchProps = { searchQuery, onSearchChange }
  let cartCount = 0
  for (const quantity of cart.values()) cartCount += quantity

  function closeMobileMenu() {
    setMobileMenuOpen(false)
    menuToggle.current.focus()
  }

  function handleMenuKeyDown(event) {
    if (event.key !== 'Escape' || !mobileMenuOpen) return
    event.preventDefault()
    closeMobileMenu()
  }

  const navigation = (
    <nav className="public-nav" aria-label="Navegación principal">
      <a className="public-nav-link" href={HOME_HASH} aria-current={isHome ? 'page' : undefined} onClick={onHomeClick}>
        Inicio
      </a>
      <a className="public-nav-link" href={MENU_HASH} aria-current={isMenu ? 'page' : undefined}>Menú</a>
      <a className="public-nav-link" href={DELIVERIES_HASH} aria-current={isDeliveries ? 'page' : undefined}>
        Entregas
      </a>
      <a className="public-nav-link" href={ABOUT_HASH} aria-current={isAbout ? 'page' : undefined}>
        Nosotros
      </a>
      <a className="public-nav-link" href={TRACK_ORDER_HASH} aria-current={isTrackOrder ? 'page' : undefined}>
        Rastrear pedido
      </a>
    </nav>
  )

  return (
    <header className="public-header">
      <div className="public-header-inner">
        <a
          className="public-brand"
          href={HOME_HASH}
          aria-label="Pachamole Bolivia, volver al inicio"
          onClick={(event) => {
            setMobileMenuOpen(false)
            onHomeClick?.(event)
          }}
        >
          <img className="public-brand-logo" src={logoPachamole} alt="" />
        </a>
        {navigation}
        <HeaderSearch {...searchProps} placeholder="Buscar…" />
        <a
          className="public-cart-link"
          href={CART_HASH}
          aria-current={isCart ? 'page' : undefined}
          aria-label={`Carrito (${cartCount} ${cartCount === 1 ? 'artículo' : 'artículos'})`}
          onClick={() => setMobileMenuOpen(false)}
        >
          <img className="public-cart-icon" src={cartIcon} alt="" />
          <span aria-hidden="true">{cartCount}</span>
        </a>
        <button
          ref={menuToggle}
          className="public-menu-toggle"
          type="button"
          aria-controls="public-mobile-menu"
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
          onClick={() => setMobileMenuOpen((open) => !open)}
          onKeyDown={handleMenuKeyDown}
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d={mobileMenuOpen ? 'M6 6l12 12M18 6 6 18' : 'M4 6h16M4 12h16M4 18h16'} />
          </svg>
        </button>
      </div>
      <div
        id="public-mobile-menu"
        className="public-mobile-menu"
        hidden={!mobileMenuOpen}
        onClick={(event) => {
          if (event.target.closest('a')) closeMobileMenu()
        }}
        onKeyDown={handleMenuKeyDown}
      >
        {mobileMenuOpen && (
          <>
            <HeaderSearch {...searchProps} placeholder="Buscar tacos, nachos, combos..." onSearchSubmit={closeMobileMenu} />
            {navigation}
          </>
        )}
      </div>
    </header>
  )
}
