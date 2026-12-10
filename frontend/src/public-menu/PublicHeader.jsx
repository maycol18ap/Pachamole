import cartIcon from '../assets/icono_carrito.svg'
import logoPachamole from '../assets/logo_pachamole.svg'
import { ABOUT_HASH, CART_HASH, DELIVERIES_HASH, HOME_HASH, MENU_HASH } from '../public-navigation.js'

export default function PublicHeader({
  isHome, isMenu, isDeliveries, isAbout, isCart, cart, searchQuery, onSearchChange, onHomeClick,
}) {
  let cartCount = 0
  for (const quantity of cart.values()) cartCount += quantity

  return (
    <header className="public-header">
      <div className="public-header-inner">
        <a className="public-brand" href={HOME_HASH} aria-label="Pachamole Bolivia, volver al inicio" onClick={onHomeClick}>
          <img className="public-brand-logo" src={logoPachamole} alt="" />
        </a>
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
        </nav>
        <form
          className="public-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            window.location.hash = MENU_HASH
          }}
        >
          <input
            type="search"
            aria-label="Buscar productos del menú"
            placeholder="Buscar…"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          <button type="submit" aria-label="Buscar">
            <span className="public-search-icon" aria-hidden="true" />
          </button>
        </form>
        <a
          className="public-cart-link"
          href={CART_HASH}
          aria-current={isCart ? 'page' : undefined}
          aria-label={`Carrito (${cartCount} ${cartCount === 1 ? 'artículo' : 'artículos'})`}
        >
          <img className="public-cart-icon" src={cartIcon} alt="" />
          <span aria-hidden="true">{cartCount}</span>
        </a>
      </div>
    </header>
  )
}
