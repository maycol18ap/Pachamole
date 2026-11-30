import { useEffect, useState } from 'react'
import { fetchProducts } from './services/products.js'
import './App.css'

const priceFormatter = new Intl.NumberFormat('es-BO', {
  style: 'currency',
  currency: 'BOB',
})

function App() {
  const [products, setProducts] = useState([])
  const [nextOffset, setNextOffset] = useState(null)
  const [requestedOffset, setRequestedOffset] = useState(0)
  const [error, setError] = useState(null)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const isLoading = requestedOffset !== null

  useEffect(() => {
    if (requestedOffset === null) return

    const controller = new AbortController()

    async function loadPage() {
      try {
        const page = await fetchProducts(requestedOffset, controller.signal)
        if (controller.signal.aborted) return

        setProducts((current) => {
          const productsById = new Map(current.map((product) => [product.productId, product]))
          for (const product of page.products) {
            productsById.set(product.productId, product)
          }
          return [...productsById.values()]
        })
        setNextOffset(page.nextOffset)
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause.message)
      } finally {
        if (!controller.signal.aborted) setRequestedOffset(null)
      }
    }

    loadPage()
    return () => controller.abort()
  }, [requestedOffset])

  function requestPage(offset) {
    setError(null)
    setRequestedOffset(offset)
  }

  function toggleProduct(product) {
    if (!product.available) return

    setSelectedIds((current) => {
      const updated = new Set(current)
      if (updated.has(product.productId)) updated.delete(product.productId)
      else updated.add(product.productId)
      return updated
    })
  }

  return (
    <main className="catalog">
      <h1>Menú Pachamole</h1>

      {requestedOffset === 0 && <p role="status">Cargando catálogo…</p>}
      {error && nextOffset === null && (
        <div className="catalog-actions">
          <p role="alert">{error}</p>
          <button type="button" onClick={() => requestPage(0)}>Reintentar</button>
        </div>
      )}
      {!isLoading && !error && products.length === 0 && (
        <p role="status">El catálogo está vacío por el momento.</p>
      )}

      {products.length > 0 && (
        <ul className="product-list">
          {products.map((product) => {
            const isSelected = product.available && selectedIds.has(product.productId)
            const action = isSelected ? 'Quitar' : 'Agregar'

            return (
              <li className="product-card" key={product.productId}>
                <span className="product-category">{product.category.name}</span>
                <h2>{product.name}</h2>
                <p className="product-price">{priceFormatter.format(product.priceMinor / 100)}</p>
                {!product.available && <p>Agotado</p>}
                <button
                  type="button"
                  aria-label={`${action} ${product.name}`}
                  disabled={!product.available}
                  onClick={() => toggleProduct(product)}
                >
                  {action}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {nextOffset !== null && (
        <div className="catalog-actions">
          {error && <p role="alert">{error}</p>}
          {isLoading && <p role="status">Cargando más productos…</p>}
          <button type="button" disabled={isLoading} onClick={() => requestPage(nextOffset)}>
            {error ? 'Reintentar carga de más productos' : 'Cargar más'}
          </button>
        </div>
      )}
    </main>
  )
}

export default App
