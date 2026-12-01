import { useEffect, useReducer, useState } from 'react'
import Checkout from './Checkout.jsx'
import { cartReducer, summarizeCart } from './cart.js'
import { emptyCheckoutDraft } from './checkout.js'
import { fetchProducts } from './services/products.js'
import './App.css'

const priceFormatter = new Intl.NumberFormat('es-BO', {
  style: 'currency',
  currency: 'BOB',
})

function formatPrice(priceMinor) {
  return priceFormatter.format(priceMinor / 100)
}

function EmptyCart() {
  return (
    <div className="cart-summary">
      <p role="status">Tu carrito está vacío.</p>
      <a href="#/">Volver al menú</a>
    </div>
  )
}

function Cart({ products, cart, dispatch }) {
  const { lines, subtotalMinor } = summarizeCart(products, cart)

  return (
    <>
      <h1>Carrito</h1>

      {lines.length === 0 ? (
        <EmptyCart />
      ) : (
        <>
          <ul className="product-list">
            {lines.map(({ product, quantity, subtotalMinor: lineSubtotalMinor }) => (
              <li className="product-card" key={product.productId}>
                <h2>{product.name}</h2>
                <p>Precio unitario: {formatPrice(product.priceMinor)}</p>
                <p className="product-price">Subtotal: {formatPrice(lineSubtotalMinor)}</p>
                {!product.available && <p>Agotado</p>}
                <div className="cart-controls">
                  <button
                    type="button"
                    aria-label={`Disminuir cantidad de ${product.name}`}
                    disabled={quantity === 1}
                    onClick={() => dispatch({ type: 'decrease', productId: product.productId })}
                  >
                    −
                  </button>
                  <span aria-live="polite">Cantidad: {quantity}</span>
                  <button
                    type="button"
                    aria-label={`Aumentar cantidad de ${product.name}`}
                    disabled={!product.available}
                    onClick={() => dispatch({ type: 'add', product })}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    aria-label={`Quitar ${product.name}`}
                    onClick={() => dispatch({ type: 'remove', productId: product.productId })}
                  >
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="cart-summary">
            <p className="product-price" aria-live="polite">
              Subtotal estimado: {formatPrice(subtotalMinor)}
            </p>
            <p>El servidor confirmará el subtotal al registrar el pedido.</p>
            <a className="catalog-button" href="#/checkout">Continuar a los datos de entrega</a>
          </div>
        </>
      )}
    </>
  )
}

function App() {
  const [products, setProducts] = useState([])
  const [nextOffset, setNextOffset] = useState(null)
  const [requestedOffset, setRequestedOffset] = useState(0)
  const [error, setError] = useState(null)
  const [cart, dispatch] = useReducer(cartReducer, null, () => new Map())
  const [checkoutDraft, setCheckoutDraft] = useState(emptyCheckoutDraft)
  const [preparedOrder, setPreparedOrder] = useState(null)
  const [hash, setHash] = useState(() => window.location.hash)
  const isCart = hash === '#/carrito'
  const isCheckout = hash === '#/checkout'
  const isMenu = !isCart && !isCheckout
  const isLoading = requestedOffset !== null

  useEffect(() => {
    function updateRoute() {
      setHash(window.location.hash)
    }

    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [])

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

  function updateCart(action) {
    dispatch(action)
    setPreparedOrder(null)
  }

  function updateCheckoutDraft(name, value) {
    setCheckoutDraft((draft) => ({ ...draft, [name]: value }))
    setPreparedOrder(null)
  }

  let checkoutScreen
  if (isCheckout) {
    checkoutScreen = cart.size === 0 ? (
      <>
        <h1>Datos de entrega</h1>
        <EmptyCart />
      </>
    ) : (
      <Checkout
        cart={cart}
        draft={checkoutDraft}
        onDraftChange={updateCheckoutDraft}
        preparedOrder={preparedOrder}
        onValidated={setPreparedOrder}
      />
    )
  }

  return (
    <div className="catalog">
      <nav className="catalog-nav" aria-label="Menú y carrito">
        <a href="#/" aria-current={isMenu ? 'page' : undefined}>Menú</a>
        <a href="#/carrito" aria-current={isCart ? 'page' : undefined}>Carrito</a>
      </nav>

      <main>
        {checkoutScreen}
        {isCart && <Cart products={products} cart={cart} dispatch={updateCart} />}
        {isMenu && (
          <>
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
                  const quantity = cart.get(product.productId)

                  return (
                    <li className="product-card" key={product.productId}>
                      <span className="product-category">{product.category.name}</span>
                      <h2>{product.name}</h2>
                      <p className="product-price">{formatPrice(product.priceMinor)}</p>
                      {!product.available && <p>Agotado</p>}
                      {quantity !== undefined && <p>En el carrito: {quantity}</p>}
                      <button
                        type="button"
                        aria-label={`Agregar ${product.name}`}
                        disabled={!product.available}
                        onClick={() => updateCart({ type: 'add', product })}
                      >
                        Agregar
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
          </>
        )}
      </main>
    </div>
  )
}

export default App
