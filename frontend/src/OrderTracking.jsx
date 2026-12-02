import { useEffect, useRef, useState } from 'react'
import { formatPrice } from './cart.js'
import { fetchTrackedOrder, uploadOrderReceipt } from './services/orders.js'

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

const maxReceiptSize = 5 * 1024 * 1024

function receiptFileError(file) {
  if (!file) return ''
  const supportedType = file.type
    ? ['image/jpeg', 'image/png'].includes(file.type)
    : /\.(jpe?g|png)$/i.test(file.name)
  if (!supportedType || file.size === 0) return 'Selecciona una imagen JPG o PNG válida.'
  if (file.size > maxReceiptSize) return 'El comprobante supera los 5 MiB.'
  return ''
}

function OrderTracking({ token }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [copyMessage, setCopyMessage] = useState('')
  const [receiptFile, setReceiptFile] = useState(null)
  const [sendingReceipt, setSendingReceipt] = useState(false)
  const [receiptFeedback, setReceiptFeedback] = useState(null)
  const receiptRequest = useRef(null)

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

    return () => {
      controller.abort()
      receiptRequest.current?.abort()
    }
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
  const acceptsReceipt = order?.orderStatus === 'pending' && ['pending', 'under_review'].includes(order.paymentStatus)
  const fileError = receiptFileError(receiptFile)

  async function submitReceipt(event) {
    event.preventDefault()
    if (!acceptsReceipt || !receiptFile || fileError || receiptRequest.current) return

    const form = event.currentTarget
    const controller = new AbortController()
    const { signal } = controller
    receiptRequest.current = controller
    setSendingReceipt(true)
    setReceiptFeedback(null)

    try {
      const statuses = await uploadOrderReceipt(token, receiptFile, signal)
      if (signal.aborted) return
      setResult({ order: { ...order, ...statuses } })
      form.reset()
      setReceiptFile(null)
      setReceiptFeedback({ message: 'Comprobante recibido. Pago en revisión' })
    } catch (error) {
      if (signal.aborted) return
      let message = error.message
      if (error.status === 409) {
        try {
          const current = await fetchTrackedOrder(token, signal)
          if (signal.aborted) return
          setResult({ order: current })
        } catch (refreshError) {
          if (signal.aborted) return
          message = `${message} ${refreshError.message}`
        }
      }
      setReceiptFeedback({ message, isError: true })
    } finally {
      receiptRequest.current = null
      if (!signal.aborted) setSendingReceipt(false)
    }
  }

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
          <p>El QR cubre solo los productos. El envío cuesta aprox. Bs 5–10, se coordina y se paga por separado.</p>
          {acceptsReceipt && (
            <form className="checkout-form" onSubmit={submitReceipt}>
              <div className="checkout-field">
                <label htmlFor="order-receipt">Comprobante de pago</label>
                <input
                  id="order-receipt"
                  type="file"
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  disabled={sendingReceipt}
                  aria-invalid={Boolean(fileError)}
                  aria-describedby={fileError ? 'order-receipt-help order-receipt-error' : 'order-receipt-help'}
                  onChange={(event) => {
                    setReceiptFile(event.target.files[0] ?? null)
                    setReceiptFeedback(null)
                  }}
                />
                <small id="order-receipt-help">Una imagen JPG o PNG de hasta 5 MiB.</small>
                {fileError && <p id="order-receipt-error" role="alert">{fileError}</p>}
              </div>
              <div className="checkout-actions">
                <button type="submit" disabled={sendingReceipt || !receiptFile || Boolean(fileError)}>
                  {receiptFeedback?.isError ? 'Reintentar envío' : 'Enviar comprobante'}
                </button>
                {sendingReceipt && <span role="status">Enviando comprobante…</span>}
              </div>
            </form>
          )}
        </>
      )}
      {receiptFeedback && <p role={receiptFeedback.isError ? 'alert' : 'status'}>{receiptFeedback.message}</p>}
      {order && (
        <div>
          <p>Guarda este enlace privado para consultar tu pedido más adelante.</p>
          <div className="checkout-actions">
            <button type="button" onClick={copyLink}>Copiar enlace privado</button>
            <p role="status">{copyMessage}</p>
          </div>
        </div>
      )}
    </div>
  )
}

export default OrderTracking
