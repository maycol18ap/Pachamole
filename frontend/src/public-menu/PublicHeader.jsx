import cartIcon from '../assets/icono_carrito.svg'
import logoPachamole from '../assets/logo_pachamole.svg'

export default function PublicHeader({ isMenu, isCart, cart, searchQuery, onSearchChange }) {
  let cartCount = 0
  for (const quantity of cart.values()) cartCount += quantity

  return (
    <header className="public-header">
      <div className="public-header-inner">
        <a className="public-brand" href="#/" aria-label="Pachamole Bolivia, volver al menú">
        <img className="public-brand-logo" src={logoPachamole} alt="" />        
        </a>
        <nav aria-label="Navegación principal">
          <a className="public-nav-link" href="#/" aria-current={isMenu ? 'page' : undefined}>Menú</a>
        </nav>
        <form
          className="public-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            window.location.hash = '#/'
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
          href="#/carrito"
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
