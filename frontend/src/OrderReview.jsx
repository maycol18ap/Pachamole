import { useEffect, useState } from 'react'
import { formatPrice, summarizeCart } from './cart.js'

const boliviaDateTime = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  dateStyle: 'long',
  timeStyle: 'short',
  hourCycle: 'h23',
})

function ShippingNotice() {
  return <p className="checkout-notice">El envío cuesta aprox. Bs 5–10. Se coordina y se paga por separado.</p>
}

function OrderReview({ products, cart, review, registration, onRegister }) {
  const [now, setNow] = useState(Date.now)
  const { pending, uncertain, message, details, receipt } = registration ?? {}
  const { lines, subtotalMinor } = summarizeCart(products, cart)

  useEffect(() => {
    if (!review || pending || uncertain) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [review, pending, uncertain])

  if (receipt) {
    return (
      <div className="order-review">
        <div role="status">
          <h1>Pedido registrado</h1>
          <dl>
            <dt>ID del pedido</dt>
            <dd>{receipt.publicId}</dd>
            <dt>Total de comida</dt>
            <dd className="product-price">{formatPrice(receipt.foodTotalMinor)}</dd>
          </dl>
          <p>Pago pendiente</p>
        </div>
        <ShippingNotice />
      </div>
    )
  }

  if (cart.size === 0) {
    return (
      <>
        <h1>Revisar pedido</h1>
        <p role="status">Tu carrito está vacío.</p>
        <a href="#/carrito">Volver al carrito</a>
      </>
    )
  }

  if (!review || (!pending && !uncertain && Date.parse(review.order.requestedFor) <= now)) {
    return (
      <>
        <h1>Revisar pedido</h1>
        <p role="status">Completa los datos de entrega con una fecha y hora futuras.</p>
        <a href="#/checkout">Volver a los datos de entrega</a>
      </>
    )
  }

  const { order, universityName } = review

  return (
    <div className="order-review">
      <h1>Revisar pedido</h1>
      <section>
        <h2>Productos</h2>
        <ul className="product-list">
          {lines.map(({ product, quantity }) => (
            <li className="product-card" key={product.productId}>
              <strong>{product.name}</strong>
              <p>Cantidad {quantity}</p>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Datos de entrega</h2>
        <dl>
          <dt>Nombre</dt>
          <dd>{order.customer.name}</dd>
          <dt>Teléfono</dt>
          <dd>{order.customer.phone}</dd>
          <dt>Universidad</dt>
          <dd>{universityName}</dd>
          <dt>Referencia de entrega</dt>
          <dd>{order.deliveryReference}</dd>
          {order.notes && <><dt>Notas</dt><dd>{order.notes}</dd></>}
          <dt>Fecha y hora de Bolivia</dt>
          <dd><time dateTime={order.requestedFor}>{boliviaDateTime.format(new Date(order.requestedFor))}</time></dd>
        </dl>
      </section>
      <dl>
        <dt>Subtotal estimado de comida</dt>
        <dd className="product-price">{formatPrice(subtotalMinor)}</dd>
      </dl>
      <ShippingNotice />
      {message && (
        <div role="alert">
          <p>{message}</p>
          {details?.length > 0 && <ul>{details.map((detail, index) => <li key={index}>{detail}</li>)}</ul>}
          {uncertain && <p>Reintenta para confirmar el resultado de este mismo pedido.</p>}
        </div>
      )}
      {pending && <p role="status">Registrando pedido…</p>}
      <div className="checkout-actions">
        {!pending && !uncertain && <a href="#/checkout">Editar datos de entrega</a>}
        <button type="button" onClick={onRegister} disabled={pending}>
          {uncertain ? 'Reintentar registro' : 'Registrar pedido'}
        </button>
      </div>
    </div>
  )
}

export default OrderReview
