import { useEffect, useReducer, useRef, useState } from 'react'
import AdminOrders from './AdminOrders.jsx'
import AdminProducts from './AdminProducts.jsx'
import AdminHomeBanners from './AdminHomeBanners.jsx'
import Checkout from './Checkout.jsx'
import OrderReview from './OrderReview.jsx'
import OrderTracking from './OrderTracking.jsx'
import HomePage from './public-home/HomePage.jsx'
import PublicFooter from './public-home/PublicFooter.jsx'
import PublicHeader from './public-menu/PublicHeader.jsx'
import PublicMenu from './public-menu/PublicMenu.jsx'
import { cartReducer, formatPrice, summarizeCart } from './cart.js'
import { emptyCheckoutDraft } from './checkout.js'
import { CART_HASH, MENU_HASH, isHomeHash } from './public-navigation.js'
import { createOrderAttempt } from './services/orders.js'
import { fetchProducts } from './services/products.js'
import './App.css'
import './public-menu/public-menu.css'
import './public-home/public-home.css'

function EmptyCart() {
  return (
    <div className="cart-summary">
      <p role="status">Tu carrito está vacío.</p>
      <a href={MENU_HASH}>Volver al menú</a>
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
  const [nextOffset, setNextOffset] = useState(0)
  const [error, setError] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [cart, dispatch] = useReducer(cartReducer, null, () => new Map())
  const [checkoutDraft, setCheckoutDraft] = useState(emptyCheckoutDraft)
  const [review, setReview] = useState(null)
  const [registration, setRegistration] = useState(null)
  const orderAttempt = useRef(null)
  const [hash, setHash] = useState(() => window.location.hash)
  const isHome = isHomeHash(hash)
  const isCart = hash === CART_HASH
  const isCheckout = hash === '#/checkout'
  const isReview = hash === '#/revisar-pedido'
  const trackingPrefix = '#/pedido/'
  const isTracking = hash === '#/pedido' || hash.startsWith(trackingPrefix)
  const isAdminProducts = hash === '#/admin/productos'
  const isAdminHomeBanners = hash === '#/admin/publicidad'
  const isAdmin = hash === '#/admin/pedidos' || isAdminProducts || isAdminHomeBanners
  const isMenu = !isHome && !isCart && !isCheckout && !isReview && !isTracking && !isAdmin
  const registrationLocked = registration?.pending || registration?.uncertain
  const shouldLoadCatalog = (isHome || isMenu) && !registrationLocked

  useEffect(() => {
    function updateRoute() {
      const nextHash = window.location.hash
      setHash(nextHash)
      if (isHomeHash(nextHash) || nextHash === MENU_HASH || nextHash === CART_HASH) {
        window.scrollTo(0, 0)
      }
    }

    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [])

  useEffect(() => {
    if (!shouldLoadCatalog || nextOffset === null || error) return

    const controller = new AbortController()

    async function loadPage() {
      try {
        const page = await fetchProducts(nextOffset, controller.signal)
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
      }
    }

    loadPage()
    return () => controller.abort()
  }, [shouldLoadCatalog, nextOffset, error])

  function searchMenu(query) {
    setSearchQuery(query)
    if (query.trim() && hash !== MENU_HASH) window.location.hash = MENU_HASH
  }

  function scrollHome() {
    if (isHome) window.scrollTo(0, 0)
  }

  function updateCart(action) {
    dispatch(action)
    resetReview()
  }

  function addProduct(product, quantity) {
    updateCart({ type: quantity === undefined ? 'add' : 'add-many', product, quantity })
  }

  function updateCheckoutDraft(name, value) {
    setCheckoutDraft((draft) => ({ ...draft, [name]: value }))
    resetReview()
  }

  function resetReview() {
    setReview(null)
    setRegistration(null)
    orderAttempt.current = null
  }

  function reviewCheckout(order, universityName) {
    resetReview()
    setReview({ order, universityName })
    window.location.hash = '#/revisar-pedido'
  }

  async function registerReviewedOrder() {
    if (!review || cart.size === 0) return
    if (!registrationLocked && Date.parse(review.order.requestedFor) <= Date.now()) {
      resetReview()
      return
    }
    if (!globalThis.crypto?.randomUUID) {
      setRegistration({ message: 'Abre Pachamole mediante HTTPS o localhost para registrar tu pedido.' })
      return
    }

    orderAttempt.current ??= createOrderAttempt(review.order)
    const request = orderAttempt.current()
    if (!request) return

    setRegistration({ pending: true })
    const result = await request
    if (result.receipt) {
      dispatch({ type: 'clear' })
      setCheckoutDraft(emptyCheckoutDraft)
      resetReview()
      window.location.hash = trackingPrefix + result.receipt.trackingToken
    } else {
      setRegistration(result)
    }
  }

  if (isAdminHomeBanners) return <AdminHomeBanners />
  if (isAdminProducts) return <AdminProducts />
  if (isAdmin) return <AdminOrders />

  let orderScreen
  if (isTracking) {
    orderScreen = <OrderTracking key={hash} token={hash.slice(trackingPrefix.length)} />
  } else if (registrationLocked && !isReview) {
    orderScreen = (
      <div className="cart-summary">
        <h1>Registro pendiente de confirmación</h1>
        <a href="#/revisar-pedido">Volver a revisar el pedido</a>
      </div>
    )
  } else if (isCheckout) {
    orderScreen = cart.size === 0 ? (
      <>
        <h1>Datos de entrega</h1>
        <EmptyCart />
      </>
    ) : (
      <Checkout
        cart={cart}
        draft={checkoutDraft}
        onDraftChange={updateCheckoutDraft}
        onValidated={reviewCheckout}
      />
    )
  } else if (isReview) {
    orderScreen = (
      <OrderReview
        products={products}
        cart={cart}
        review={review}
        registration={registration}
        onRegister={registerReviewedOrder}
      />
    )
  }

  return (
    <div className="public-site">
      {!registrationLocked && (
        <PublicHeader
          isHome={isHome}
          isMenu={isMenu}
          isCart={isCart}
          cart={cart}
          searchQuery={searchQuery}
          onSearchChange={searchMenu}
          onHomeClick={scrollHome}
        />
      )}

      <main className={shouldLoadCatalog ? (isHome ? 'public-home' : 'public-menu') : 'catalog'}>
        {orderScreen}
        {!registrationLocked && isCart && <Cart products={products} cart={cart} dispatch={updateCart} />}
        {shouldLoadCatalog && isHome && (
          <HomePage
            products={products}
            loading={nextOffset !== null && !error}
            error={error}
            onRetry={() => setError(null)}
            onMenuClick={() => searchMenu('')}
            onAdd={addProduct}
          />
        )}
        {!registrationLocked && isMenu && (
          <PublicMenu
            products={products}
            cart={cart}
            searchQuery={searchQuery}
            onClearSearch={() => searchMenu('')}
            loading={nextOffset !== null && !error}
            error={error}
            onRetry={() => setError(null)}
            onAdd={addProduct}
          />
        )}
      </main>
      {!registrationLocked && <PublicFooter onHomeClick={scrollHome} />}
    </div>
  )
}

export default App
