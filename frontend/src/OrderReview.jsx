import { useEffect, useRef, useState } from 'react'
import { formatPrice, summarizeCart } from './cart.js'
import { ProductImage } from './public-menu/ProductDetail.jsx'
import { CART_HASH } from './public-navigation.js'
import './public-order-review.css'

const boliviaDateTime = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  dateStyle: 'long',
  timeStyle: 'short',
  hourCycle: 'h23',
})

function ReviewPanel({ children }) {
  return (
    <div className="public-checkout-panel public-order-review">
      <div className="public-checkout-title"><h1 tabIndex={-1}>Revisar pedido</h1></div>
      {children}
    </div>
  )
}

function OrderReview({ products, cart, review, registration, onRegister }) {
  const [now, setNow] = useState(Date.now)
  const confirmButton = useRef(null)
  const { pending, uncertain, message, details } = registration ?? {}

  useEffect(() => {
    if (message && document.activeElement === document.body) confirmButton.current?.focus()
  }, [registration, message])

  useEffect(() => {
    if (!review || pending || uncertain) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [review, pending, uncertain])

  const empty = cart.size === 0
  const validReview = review && (pending || uncertain || Date.parse(review.order.requestedFor) > now)
  if (empty || !validReview) {
    return (
      <ReviewPanel>
        <div className="public-checkout-empty">
          <p role="status">
            {empty ? 'Tu carrito está vacío.' : 'Completa los datos de entrega con una fecha y hora futuras.'}
          </p>
          <a className="public-action" href={empty ? CART_HASH : '#/checkout'}>
            {empty ? 'Volver al carrito' : 'Volver a los datos de entrega'}
          </a>
        </div>
      </ReviewPanel>
    )
  }

  const { order, universityName } = review
  const { lines, subtotalMinor } = summarizeCart(products, cart)
  const action = message ? 'Reintentar registro' : 'Confirmar pedido'

  return (
    <ReviewPanel>
      <div className="public-checkout-body">
        <section className="public-review-section" aria-labelledby="review-products-title">
          <h2 id="review-products-title">Productos</h2>
          <ul className="public-review-products">
            {lines.map(({ product, quantity, subtotalMinor: lineSubtotalMinor }) => (
              <li key={product.productId}>
                <div className="public-review-photo"><ProductImage product={product} /></div>
                <div>
                  <h3>{product.name}</h3>
                  <p>Cantidad {quantity}</p>
                </div>
                <span className="public-price">{formatPrice(lineSubtotalMinor)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="public-review-section" aria-labelledby="review-delivery-title">
          <h2 id="review-delivery-title">Datos de entrega</h2>
          <dl className="public-checkout-grid public-review-delivery">
            <div>
              <dt>Nombre</dt>
              <dd>{order.customer.name}</dd>
            </div>
            <div>
              <dt>Teléfono</dt>
              <dd>{order.customer.phone}</dd>
            </div>
            <div>
              <dt>Universidad</dt>
              <dd>{universityName}</dd>
            </div>
            <div>
              <dt>Fecha y hora de Bolivia</dt>
              <dd><time dateTime={order.requestedFor}>{boliviaDateTime.format(new Date(order.requestedFor))}</time></dd>
            </div>
            <div>
              <dt>Referencia de entrega</dt>
              <dd>{order.deliveryReference}</dd>
            </div>
            {order.notes && (
              <div>
                <dt>Notas</dt>
                <dd>{order.notes}</dd>
              </div>
            )}
          </dl>
        </section>

        <section className="public-checkout-summary" aria-labelledby="review-summary-title">
          <h2 id="review-summary-title">Resumen</h2>
          <dl className="public-checkout-total">
            <dt>Subtotal estimado de comida</dt>
            <dd>{formatPrice(subtotalMinor)}</dd>
          </dl>
          <p className="public-checkout-help">
            El QR cubre solo los productos. El envío cuesta aprox. Bs 5–10, se coordina por WhatsApp y se paga por separado.
          </p>
        </section>

        {message && (
          <div className="public-review-error" role="alert">
            <p>{message}</p>
            {details?.length > 0 && <ul>{details.map((detail, index) => <li key={index}>{detail}</li>)}</ul>}
            {uncertain && <p>Reintenta para confirmar el resultado de este mismo pedido.</p>}
          </div>
        )}
      </div>

      <div className="public-checkout-actions">
        <span className="public-visually-hidden" role="status">{pending && 'Confirmando pedido…'}</span>
        {!pending && !uncertain && <a href="#/checkout">Volver a editar</a>}
        <button ref={confirmButton} type="button" onClick={onRegister} disabled={pending}>
          {pending ? 'Confirmando pedido…' : action}
        </button>
      </div>
    </ReviewPanel>
  )
}

export default OrderReview
