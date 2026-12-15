import { useEffect, useRef, useState } from 'react'
import { formatPrice } from '../cart.js'
import { CART_HASH } from '../public-navigation.js'
import ProductDetail, { Availability, ProductImage } from './ProductDetail.jsx'

const categoryOrder = ['snacks', 'combos', 'refrescos', 'extras']

function searchText(value) {
  return value.toLocaleLowerCase('es-BO').normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

function menuSections(products, query) {
  const categories = new Map()

  for (const product of products) {
    const { slug, name } = product.category
    if (query && ![product.name, name, product.description ?? '']
      .some((value) => searchText(value).includes(query))) continue

    if (!categories.has(slug)) categories.set(slug, { slug, name, items: [] })
    categories.get(slug).items.push(product)
  }

  const ordered = categoryOrder.map((slug) => categories.get(slug)).filter(Boolean)
  const additional = [...categories.values()].filter(({ slug }) => !categoryOrder.includes(slug))
  return [...ordered, ...additional]
}

function ProductCard({ product, onInspect, onAdd }) {
  return (
    <article className="public-product">
      <Availability available={product.available} />
      <button
        className="public-product-image"
        type="button"
        aria-label={`Ver detalle de ${product.name}`}
        onClick={() => onInspect(product)}
      >
        <ProductImage product={product} />
      </button>
      <div className="public-product-copy">
        <h3><button type="button" onClick={() => onInspect(product)}>{product.name}</button></h3>
        {product.description && <p>{product.description}</p>}
      </div>
      <div className="public-product-actions">
        <span className="public-price">{formatPrice(product.priceMinor)}</span>
        <button
          className="public-action public-action-add"
          type="button"
          aria-label={product.available ? `Añadir ${product.name} al carrito` : undefined}
          disabled={!product.available}
          onClick={() => onAdd(product)}
        >
          {product.available ? 'Añadir al carrito' : 'Agotado'}
        </button>
      </div>
    </article>
  )
}

export default function PublicMenu({
  products, cart, searchQuery, onClearSearch, loading, error, onRetry, onAdd,
}) {
  const [inspectedItem, setInspectedItem] = useState(null)
  const [recentAddition, setRecentAddition] = useState(null)
  const sectionHeadings = useRef(new Map())
  const query = searchText(searchQuery.trim())
  const ready = !loading && !error
  const sections = ready ? menuSections(products, query) : []
  const resultCount = sections.reduce((sum, section) => sum + section.items.length, 0)
  let cartCount = 0
  for (const quantity of cart.values()) cartCount += quantity

  const addedProduct = recentAddition && cart.get(recentAddition.productId) > recentAddition.previousQuantity
    ? recentAddition.name
    : null

  useEffect(() => {
    if (!recentAddition) return

    const timeout = window.setTimeout(() => setRecentAddition(null), 2800)
    return () => window.clearTimeout(timeout)
  }, [recentAddition])

  function addFromMenu(product, quantity) {
    const { productId, name } = product
    setRecentAddition({ productId, name, previousQuantity: cart.get(productId) ?? 0 })
    onAdd(product, quantity)
  }

  return (
    <>
      <h1 className="public-visually-hidden" id="public-menu-title">Menú de Pachamole Bolivia</h1>
      {sections.length > 0 && (
        <nav className="public-categories" aria-label="Categorías del menú">
          {sections.map(({ slug, name }) => (
            <button
              type="button"
              key={slug}
              onClick={() => {
                const heading = sectionHeadings.current.get(slug)
                heading.focus({ preventScroll: true })
                heading.scrollIntoView({ block: 'start' })
              }}
            >{name}</button>
          ))}
        </nav>
      )}

      {ready && query && products.length > 0 && (
        <div className="public-search-summary">
          <p role="status">Resultados para “{searchQuery.trim()}”: {resultCount}</p>
          <button className="public-action" type="button" onClick={onClearSearch}>Ver todo el menú</button>
        </div>
      )}

      {ready && (
        products.length === 0
          ? <p className="public-menu-notice" role="status">El catálogo está vacío por el momento.</p>
          : resultCount === 0 && (
            <div className="public-menu-notice">
              <h2>No encontramos ese plato</h2>
              <p>Prueba con el nombre de un producto, un ingrediente o una categoría.</p>
            </div>
          )
      )}

      {sections.map(({ slug, name, items }) => (
        <section className="public-menu-section" aria-labelledby={`public-category-${slug}`} key={slug}>
          <h2
            id={`public-category-${slug}`}
            tabIndex={-1}
            ref={(heading) => {
              if (heading) sectionHeadings.current.set(slug, heading)
              else sectionHeadings.current.delete(slug)
            }}
          >{name}</h2>
          <div className="public-product-grid" data-category={slug}>
            {items.map((product) => (
              <ProductCard
                key={product.productId}
                product={product}
                onInspect={setInspectedItem}
                onAdd={addFromMenu}
              />
            ))}
          </div>
        </section>
      ))}

      {(loading || error) && (
        <div className="public-menu-status">
          {loading && <p role="status">Cargando menú…</p>}
          {error && (
            <>
              <p role="alert">{error}</p>
              <button className="public-action" type="button" onClick={(event) => {
                event.currentTarget.closest('main').focus()
                onRetry()
              }}>Reintentar</button>
            </>
          )}
        </div>
      )}

      <div className={cartCount > 0 ? 'public-menu-cart-bar' : 'public-visually-hidden'}>
        <p role="status">
          {cartCount > 0 && (
            <span key={cartCount}>
              {addedProduct ? `¡${addedProduct} añadido al carrito!` : 'Tu carrito está listo para revisar'}
            </span>
          )}
        </p>
        {cartCount > 0 && <a href={CART_HASH}>Ver carrito ({cartCount})</a>}
      </div>

      {inspectedItem && (
        <ProductDetail product={inspectedItem} onClose={() => setInspectedItem(null)} onAdd={addFromMenu} />
      )}
    </>
  )
}
