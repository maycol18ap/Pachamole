import { useEffect, useReducer, useRef, useState } from 'react'
import AdminOrders from './AdminOrders.jsx'
import AdminProducts from './AdminProducts.jsx'
import AdminHomeBanners from './AdminHomeBanners.jsx'
import AdminAnalytics from './AdminAnalytics.jsx'
import AdminReviews from './AdminReviews.jsx'
import { getAdminSection } from './admin/admin-navigation.js'
import Checkout from './Checkout.jsx'
import OrderReview from './OrderReview.jsx'
import OrderTracking from './OrderTracking.jsx'
import TrackOrderPage from './TrackOrderPage.jsx'
import NosotrosPage from './public-about/NosotrosPage.jsx'
import CartPage from './public-cart/CartPage.jsx'
import EntregasPage from './public-deliveries/EntregasPage.jsx'
import HomePage from './public-home/HomePage.jsx'
import PublicFooter from './public-home/PublicFooter.jsx'
import NotFoundPage from './public-home/NotFoundPage.jsx'
import PublicHeader from './public-menu/PublicHeader.jsx'
import PublicMenu from './public-menu/PublicMenu.jsx'
import { cartReducer } from './cart.js'
import { emptyCheckoutDraft } from './checkout.js'
import {
  ABOUT_HASH, CART_HASH, DELIVERIES_HASH, MENU_HASH, TRACK_ORDER_HASH, TRACKING_PREFIX, isHomeHash,
} from './public-navigation.js'
import { createOrderAttempt } from './services/orders.js'
import { fetchProducts } from './services/products.js'
import './App.css'
import './public-menu/public-menu.css'
import './public-home/public-home.css'

const adminPages = {
  orders: AdminOrders,
  products: AdminProducts,
  banners: AdminHomeBanners,
  analytics: AdminAnalytics,
  reviews: AdminReviews,
}

function keepFocusBelowHeader(event) {
  const { currentTarget, target } = event
  if (target === currentTarget || target.closest('dialog')) return
  const header = currentTarget.previousElementSibling
  if (!header?.matches('.public-header')) return

  requestAnimationFrame(() => {
    if (document.activeElement !== target) return
    const visibleControl = target.type === 'radio' ? target.closest('label') ?? target : target
    const distance = visibleControl.getBoundingClientRect().top - header.getBoundingClientRect().bottom
    if (distance < 6) window.scrollBy(0, distance - 6)
  })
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
  const [recentOrder, setRecentOrder] = useState(null)
  const orderAttempt = useRef(null)
  const [hash, setHash] = useState(() => window.location.hash)
  const previousHash = useRef(hash)
  const main = useRef(null)
  const isHome = isHomeHash(hash)
  const isMenu = hash === MENU_HASH
  const isDeliveries = hash === DELIVERIES_HASH
  const isAbout = hash === ABOUT_HASH
  const isCart = hash === CART_HASH
  const isCheckout = hash === '#/checkout'
  const isReview = hash === '#/revisar-pedido'
  const isTracking = hash === '#/pedido' || hash.startsWith(TRACKING_PREFIX)
  const AdminPage = adminPages[getAdminSection(hash)]
  const registrationLocked = registration?.pending || registration?.uncertain
  const showTrackOrder = hash === TRACK_ORDER_HASH && !registrationLocked
  const showNotFound = !registrationLocked &&
    ![isHome, isMenu, isDeliveries, isAbout, isCart, isCheckout, isReview, isTracking, showTrackOrder, AdminPage].some(Boolean)
  const showCart = isCart && !registrationLocked
  const showDeliveries = isDeliveries && !registrationLocked
  const showAbout = isAbout && !registrationLocked
  const shouldLoadCatalog = (isHome || isMenu) && !registrationLocked
  let mainClass = 'catalog'
  if (shouldLoadCatalog) mainClass = isHome ? 'public-home' : 'public-menu'
  if (showCart) mainClass = 'public-cart'
  if (isReview || isTracking || showNotFound || (isCheckout && !registrationLocked)) mainClass = 'public-checkout'
  if (showDeliveries) mainClass = 'public-deliveries'
  if (showAbout) mainClass = 'public-about'
  if (showTrackOrder) mainClass = 'public-checkout public-track-order'

  useEffect(() => {
    function updateRoute() {
      const nextHash = window.location.hash
      setHash(nextHash)
      if (!getAdminSection(nextHash)) window.scrollTo(0, 0)
    }

    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [])

  useEffect(() => {
    if (previousHash.current === hash) return
    previousHash.current = hash
    if (!(isMenu || isCart || isCheckout || isReview || isTracking || showTrackOrder)) return
    if (isMenu && document.activeElement?.matches('.public-search input')) return

    const destination = isMenu ? main.current : main.current?.querySelector('h1')
    destination?.focus({ preventScroll: true })
  }, [hash, isMenu, isCart, isCheckout, isReview, isTracking, showTrackOrder])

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
    setCheckoutDraft((draft) => ({
      ...draft,
      [name]: value,
      ...(name === 'deliveryDate' && { requestedFor: '' }),
    }))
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
      const { trackingToken } = result.receipt
      setRecentOrder({
        trackingToken,
        name: review.order.customer.name,
        universityName: review.universityName,
        deliveryReference: review.order.deliveryReference,
        requestedFor: review.order.requestedFor,
      })
      dispatch({ type: 'clear' })
      setCheckoutDraft(emptyCheckoutDraft)
      resetReview()
      window.location.hash = TRACKING_PREFIX + trackingToken
    } else {
      setRegistration(result)
    }
  }

  if (AdminPage) return <AdminPage />

  let orderScreen
  if (isTracking) {
    const token = hash.slice(TRACKING_PREFIX.length)
    orderScreen = <OrderTracking key={hash} token={token} checkoutDetails={recentOrder?.trackingToken === token ? recentOrder : null} />
  } else if (registrationLocked && !isReview) {
    orderScreen = (
      <div className="cart-summary">
        <h1 tabIndex={-1}>Registro pendiente de confirmación</h1>
        <a href="#/revisar-pedido">Volver a revisar el pedido</a>
      </div>
    )
  } else if (isCheckout) {
    orderScreen = (
      <Checkout
        products={products}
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
          isDeliveries={isDeliveries}
          isAbout={isAbout}
          isTrackOrder={showTrackOrder}
          isCart={isCart}
          cart={cart}
          searchQuery={searchQuery}
          onSearchChange={searchMenu}
          onHomeClick={scrollHome}
        />
      )}

      <main
        ref={main}
        className={mainClass}
        tabIndex={-1}
        aria-labelledby={isMenu && !registrationLocked ? 'public-menu-title' : undefined}
        onFocus={keepFocusBelowHeader}
      >
        {orderScreen}
        {showCart && <CartPage products={products} cart={cart} onChange={updateCart} />}
        {showDeliveries && <EntregasPage />}
        {showAbout && <NosotrosPage />}
        {showTrackOrder && <TrackOrderPage />}
        {showNotFound && <NotFoundPage />}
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
