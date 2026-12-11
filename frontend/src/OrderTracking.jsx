import { useEffect, useRef, useState } from 'react'
import { formatPrice } from './cart.js'
import { orderLabels, paymentLabels } from './order-status.js'
import { fetchTrackedOrder, paymentQrUrl, uploadOrderReceipt } from './services/orders.js'
import { trackingWhatsAppUrl } from './whatsapp.js'
import './public-order-tracking.css'

const maxReceiptSize = 5 * 1024 * 1024
const kitchenWhatsAppNumber = import.meta.env.VITE_KITCHEN_WHATSAPP_NUMBER?.trim()
  || import.meta.env.VITE_WHATSAPP_NUMBER?.trim()

function receiptFileError(file) {
  if (!file) return ''
  const supportedType = file.type
    ? ['image/jpeg', 'image/png'].includes(file.type)
    : /\.(jpe?g|png)$/i.test(file.name)
  if (!supportedType || file.size === 0) return 'Selecciona una imagen JPG o PNG válida.'
  if (file.size > maxReceiptSize) return 'El comprobante supera los 5 MiB.'
  return ''
}

function PaymentQr({ token, order }) {
  const [imageStatus, setImageStatus] = useState('loading')
  const heading = useRef(null)

  return (
    <>
      <h2 ref={heading} id="tracking-qr" tabIndex={-1}>Pagar por QR</h2>
      {imageStatus === 'loading' && <p role="status">Cargando QR de pago…</p>}
      {imageStatus === 'error' ? (
        <div className="public-checkout-lookup">
          <p role="alert">QR de pago no disponible.</p>
          <button type="button" onClick={() => {
            heading.current.focus()
            setImageStatus('loading')
          }}>Reintentar QR</button>
        </div>
      ) : (
        <div className="public-tracking-qr">
          <img
            src={paymentQrUrl(token)}
            alt="QR de cobro de Pachamole"
            width="220"
            height="220"
            referrerPolicy="no-referrer"
            onLoad={() => setImageStatus('loaded')}
            onError={() => setImageStatus('error')}
          />
          <div>
            <p>Total de productos <strong className="public-price">{formatPrice(order.foodTotalMinor)}</strong></p>
            <p>Escanea el QR e ingresa este monto en tu app bancaria.</p>
          </div>
        </div>
      )}
    </>
  )
}

function OrderTracking({ token }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [copyMessage, setCopyMessage] = useState('')
  const [receiptFile, setReceiptFile] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [refreshError, setRefreshError] = useState('')
  const [receiptFeedback, setReceiptFeedback] = useState(null)
  const orderRequest = useRef(null)
  const heading = useRef(null)
  const receiptInput = useRef(null)
  const actionFocus = useRef(null)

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
      orderRequest.current?.abort()
    }
  }, [token, attempt])

  useEffect(() => {
    if (pendingAction || !actionFocus.current) return
    const previous = actionFocus.current
    actionFocus.current = null
    if (document.activeElement !== document.body && document.activeElement !== previous) return
    const target = previous.isConnected && !previous.disabled ? previous : receiptInput.current ?? heading.current
    target.focus()
  }, [pendingAction])

  function retry() {
    heading.current.focus()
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
  const whatsappUrl = order && trackingWhatsAppUrl(kitchenWhatsAppNumber, order.publicId)
  const awaitingPayment = order?.orderStatus === 'pending' && order.paymentStatus === 'pending'
  const acceptsReceipt = order?.orderStatus === 'pending' && ['pending', 'under_review'].includes(order.paymentStatus)
  const fileError = receiptFileError(receiptFile)
  const sendingReceipt = pendingAction === 'receipt'

  async function refreshOrder(event) {
    if (!order || orderRequest.current) return

    if (document.activeElement === event.currentTarget) actionFocus.current = event.currentTarget
    const controller = new AbortController()
    const { signal } = controller
    orderRequest.current = controller
    setPendingAction('refresh')
    setRefreshError('')

    try {
      const current = await fetchTrackedOrder(token, signal)
      if (signal.aborted) return
      setResult({ order: current })
      setReceiptFeedback(null)
    } catch {
      if (!signal.aborted) setRefreshError('No pudimos actualizar los estados. Inténtalo de nuevo.')
    } finally {
      orderRequest.current = null
      if (!signal.aborted) setPendingAction(null)
    }
  }

  async function submitReceipt(event) {
    event.preventDefault()
    if (!acceptsReceipt || !receiptFile || fileError || orderRequest.current) return

    const form = event.currentTarget
    if (form.contains(document.activeElement)) actionFocus.current = document.activeElement
    const controller = new AbortController()
    const { signal } = controller
    orderRequest.current = controller
    setPendingAction('receipt')
    setReceiptFeedback(null)

    try {
      const statuses = await uploadOrderReceipt(token, receiptFile, signal)
      if (signal.aborted) return
      setResult({ order: { ...order, ...statuses } })
      setRefreshError('')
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
          setRefreshError('')
        } catch (refreshError) {
          if (signal.aborted) return
          message = `${message} ${refreshError.message}`
        }
      }
      setReceiptFeedback({ message, isError: true, invalidFile: [413, 415, 422].includes(error.status) })
    } finally {
      orderRequest.current = null
      if (!signal.aborted) setPendingAction(null)
    }
  }

  return (
    <div className="public-checkout-panel public-tracking">
      <div className="public-checkout-title"><h1 ref={heading} tabIndex={-1}>Seguimiento del pedido</h1></div>
      <div className="public-checkout-body">
        {!result && <p role="status">Consultando pedido…</p>}
        {result?.error && (
          <div className="public-checkout-lookup">
            <p role="alert">{result.error}</p>
            <button type="button" onClick={retry}>Reintentar</button>
          </div>
        )}
        {order === null && <p role="status">Pedido no encontrado.</p>}
        {order && (
          <>
            <dl className="public-checkout-summary public-tracking-overview">
              <div>
                <dt>ID público del pedido</dt>
                <dd>{order.publicId}</dd>
              </div>
              <div>
                <dt>Total de comida</dt>
                <dd>{formatPrice(order.foodTotalMinor)}</dd>
              </div>
            </dl>

            <dl className="public-tracking-statuses" aria-live="polite">
              <div>
                <dt>Estado del pedido</dt>
                <dd>{orderLabels.get(order.orderStatus) ?? 'Estado no disponible'}</dd>
              </div>
              <div>
                <dt>Estado del pago</dt>
                <dd>{paymentLabels.get(order.paymentStatus) ?? 'Estado no disponible'}</dd>
              </div>
            </dl>

            <div className="public-tracking-utilities">
              <div className="public-checkout-actions public-tracking-actions">
                <button type="button" disabled={pendingAction !== null} onClick={refreshOrder}>
                  {pendingAction === 'refresh' ? 'Actualizando estado…' : 'Actualizar estado'}
                </button>
                <button className="public-tracking-copy" type="button" onClick={copyLink}>
                  Copiar enlace privado
                </button>
              </div>
              <p className="public-checkout-help" role="status">{copyMessage}</p>
              {pendingAction === 'refresh' && <p role="status">Actualizando estados…</p>}
              {refreshError && <p role="alert">{refreshError}</p>}
            </div>

            <section className="public-checkout-summary public-tracking-payment" aria-labelledby="tracking-qr">
              {awaitingPayment && order.paymentQrAvailable ? (
                <PaymentQr token={token} order={order} />
              ) : (
                <h2 id="tracking-qr">{awaitingPayment ? 'QR de pago pendiente' : 'Pago por QR'}</h2>
              )}
              <p className="public-checkout-help">
                El QR cubre solo los productos. El envío cuesta aprox. Bs 5–10, se coordina y se paga por separado.
              </p>
              {acceptsReceipt && (
                <form className="public-tracking-receipt" onSubmit={submitReceipt}>
                  <div className="public-checkout-field">
                    <label htmlFor="order-receipt">Comprobante de pago</label>
                    <input
                      ref={receiptInput}
                      id="order-receipt"
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      disabled={sendingReceipt}
                      aria-invalid={Boolean(fileError || receiptFeedback?.invalidFile)}
                      aria-describedby={[
                        'order-receipt-help',
                        fileError && 'order-receipt-error',
                        receiptFeedback?.isError && 'order-receipt-feedback',
                      ].filter(Boolean).join(' ')}
                      onChange={(event) => {
                        setReceiptFile(event.target.files[0] ?? null)
                        setReceiptFeedback(null)
                      }}
                    />
                    <small className="public-checkout-help" id="order-receipt-help">Una imagen JPG o PNG de hasta 5 MiB.</small>
                    {fileError && <p id="order-receipt-error" role="alert">{fileError}</p>}
                  </div>
                  <div className="public-checkout-actions public-tracking-actions">
                    <button type="submit" disabled={pendingAction !== null || !receiptFile || Boolean(fileError)}>
                      {sendingReceipt ? 'Enviando comprobante…' : receiptFeedback?.isError ? 'Reintentar envío' : 'Subir comprobante'}
                    </button>
                    {sendingReceipt && <span role="status">Enviando comprobante…</span>}
                  </div>
                </form>
              )}
              {receiptFeedback && (
                <p id="order-receipt-feedback" role={receiptFeedback.isError ? 'alert' : 'status'}>{receiptFeedback.message}</p>
              )}
            </section>

            {whatsappUrl && (
              <div className="public-checkout-actions public-tracking-actions">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Contactar con cocina
                </a>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default OrderTracking
