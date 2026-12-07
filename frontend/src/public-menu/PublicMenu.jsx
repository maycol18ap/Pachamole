import { useEffect, useRef, useState } from 'react'
import { formatPrice } from '../cart.js'
import { productPhotoUrl } from '../services/products.js'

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

function ProductImage({ product }) {
  const image = productPhotoUrl(product.imageUrl)
  const [failedImage, setFailedImage] = useState(null)
  if (!image || failedImage === image) return <span className="public-no-image">Sin foto</span>
  return <img src={image} alt={product.imageAlt || product.name} loading="lazy" onError={() => setFailedImage(image)} />
}

function Availability({ available }) {
  return (
    <span className="public-availability" data-available={available}>
      {available ? 'Disponible' : 'Agotado'}
    </span>
  )
}

function ProductCard({ product, quantity, onInspect, onAdd }) {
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
        <p className="public-product-quantity" aria-live="polite">
          {quantity > 0 && `En el carrito: ${quantity}`}
        </p>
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

function ProductDetail({ product, onClose, onAdd }) {
  const dialog = useRef(null)
  const [quantity, setQuantity] = useState(1)

  useEffect(() => {
    dialog.current.showModal()
  }, [])

  function confirm() {
    if (!product.available) return
    onAdd(product, quantity)
    dialog.current.close()
  }

  return (
    <dialog
      className="public-detail"
      ref={dialog}
      aria-labelledby="public-detail-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.currentTarget === event.target) dialog.current.close()
      }}
    >
      <div className="public-detail-inner">
        <button
          className="public-detail-close"
          type="button"
          aria-label="Cerrar detalle del producto"
          onClick={() => dialog.current.close()}
        >×</button>
        <div className="public-detail-image"><ProductImage product={product} /></div>
        <div className="public-detail-copy">
          <div className="public-detail-row">
            <p>{product.category.name}</p>
            <Availability available={product.available} />
          </div>
          <h2 id="public-detail-title">{product.name}</h2>
          {product.description && <p>{product.description}</p>}
          <div className="public-detail-row public-detail-total">
            <span className="public-price">{formatPrice(product.priceMinor * quantity)}</span>
            {product.available && (
              <div className="public-quantity-control">
                <button
                  type="button"
                  aria-label="Disminuir cantidad"
                  disabled={quantity === 1}
                  onClick={() => setQuantity((current) => current - 1)}
                >−</button>
                <span aria-live="polite">{quantity}</span>
                <button
                  type="button"
                  aria-label="Aumentar cantidad"
                  onClick={() => setQuantity((current) => current + 1)}
                >+</button>
              </div>
            )}
          </div>
          <button className="public-action public-action-add" type="button" disabled={!product.available} onClick={confirm}>
            {product.available ? 'Añadir al carrito' : 'Agotado'}
          </button>
        </div>
      </div>
    </dialog>
  )
}

export default function PublicMenu({
  products, cart, searchQuery, onClearSearch, activeOffset, nextOffset, error, onRequestPage, onAdd,
}) {
  const [inspectedItem, setInspectedItem] = useState(null)
  const sectionHeadings = useRef(new Map())
  const query = searchText(searchQuery.trim())
  const sections = menuSections(products, query)
  const resultCount = sections.reduce((sum, section) => sum + section.items.length, 0)
  const loading = activeOffset !== null

  return (
    <>
      <h1 className="public-visually-hidden">Menú de Pachamole Bolivia</h1>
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

      {query && products.length > 0 && (
        <div className="public-search-summary">
          <p role="status">
            {nextOffset === null
              ? `Resultados para “${searchQuery.trim()}”: ${resultCount}`
              : `Resultados cargados para “${searchQuery.trim()}”: ${resultCount}`}
          </p>
          <button className="public-action" type="button" onClick={onClearSearch}>Ver todo el menú</button>
        </div>
      )}

      {!loading && !error && nextOffset === null && (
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
                quantity={cart.get(product.productId)}
                onInspect={setInspectedItem}
                onAdd={onAdd}
              />
            ))}
          </div>
        </section>
      ))}

      {(loading || error || nextOffset !== null) && (
        <div className="public-menu-status">
          {loading && <p role="status">{activeOffset === 0 ? 'Cargando catálogo…' : 'Cargando más productos…'}</p>}
          {error && <p role="alert">{error}</p>}
          {(error || (nextOffset !== null && !query)) && (
            <button
              className="public-action"
              type="button"
              disabled={loading}
              onClick={() => onRequestPage(nextOffset ?? 0)}
            >
              {error ? (nextOffset === null ? 'Reintentar' : 'Reintentar carga de más productos') : 'Cargar más'}
            </button>
          )}
        </div>
      )}

      {inspectedItem && (
        <ProductDetail product={inspectedItem} onClose={() => setInspectedItem(null)} onAdd={onAdd} />
      )}
    </>
  )
}
