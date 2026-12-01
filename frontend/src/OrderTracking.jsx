import { useEffect, useState } from 'react'
import { formatPrice } from './cart.js'
import { fetchTrackedOrder } from './services/orders.js'

const orderLabels = new Map([
  ['pending', 'Registrado'],
  ['scheduled', 'Programado'],
  ['preparing', 'En preparación'],
  ['ready', 'Listo'],
  ['on_the_way', 'En camino'],
  ['delivered', 'Entregado'],
  ['cancelled', 'Cancelado'],
])

const paymentLabels = new Map([
  ['pending', 'Pago pendiente'],
  ['under_review', 'Pago en revisión'],
  ['issue', 'Incidencia con el pago'],
  ['verified', 'Pago verificado'],
  ['refund_pending', 'Reembolso pendiente'],
])

function OrderTracking({ token }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [copyMessage, setCopyMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    // StrictMode cancela el primer montaje de prueba antes de esta microtarea.
    queueMicrotask(async () => {
      if (signal.aborted) return
      try {
        const order = await fetchTrackedOrder(token, signal)
        if (!signal.aborted) setResult({ order })
      } catch (error) {
        if (!signal.aborted) setResult({ error: error.message })
      }
    })

    return () => controller.abort()
  }, [token, attempt])

  function retry() {
    setResult(null)
    setAttempt((current) => current + 1)
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopyMessage('Enlace privado copiado.')
    } catch {
      setCopyMessage('Copia el enlace desde la barra de direcciones de tu navegador.')
    }
  }

  const order = result?.order

  return (
    <div className="order-review">
      <h1>Seguimiento del pedido</h1>
      {!result && <p role="status">Consultando pedido…</p>}
      {result?.error && (
        <div className="checkout-actions">
          <p role="alert">{result.error}</p>
          <button type="button" onClick={retry}>Reintentar</button>
        </div>
      )}
      {order === null && <p role="status">Pedido no encontrado.</p>}
      {order && (
        <>
          <dl>
            <dt>ID público del pedido</dt>
            <dd>{order.publicId}</dd>
            <dt>Total de comida</dt>
            <dd className="product-price">{formatPrice(order.foodTotalMinor)}</dd>
            <dt>Estado del pedido</dt>
            <dd>{orderLabels.get(order.orderStatus) ?? 'Estado no disponible'}</dd>
            <dt>Estado del pago</dt>
            <dd>{paymentLabels.get(order.paymentStatus) ?? 'Estado no disponible'}</dd>
          </dl>
          <p className="checkout-notice">QR de pago pendiente</p>
          <p>El envío cuesta aprox. Bs 5–10. Se coordina y se paga por separado.</p>
          <div>
            <p>Guarda este enlace privado para consultar tu pedido más adelante.</p>
            <div className="checkout-actions">
              <button type="button" onClick={copyLink}>Copiar enlace privado</button>
              <p role="status">{copyMessage}</p>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default OrderTracking
