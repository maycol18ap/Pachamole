import { useEffect, useRef, useState } from 'react'
import cookingMascot from './assets/about/pacha_con_sarten_3a42e357.svg'
import trackingMascot from './assets/tracking/pacha_rastreo.svg'
import { formatPrice } from './cart.js'
import { formatBoliviaDateTime } from './checkout.js'
import { orderLabels, paymentLabels } from './order-status.js'
import { MENU_HASH } from './public-navigation.js'
import OrderReviewForm from './OrderReviewForm.jsx'
import { fetchTrackedOrder, paymentQrUrl, uploadOrderReceipt } from './services/orders.js'
import { trackingWhatsAppUrl } from './whatsapp.js'
import './public-order-tracking.css'

const maxReceiptSize = 5 * 1024 * 1024
const refreshInterval = 15_000
const kitchenWhatsAppNumber = import.meta.env.VITE_KITCHEN_WHATSAPP_NUMBER?.trim()
  || import.meta.env.VITE_WHATSAPP_NUMBER?.trim()
const celebrationMascots = import.meta.glob('./assets/tracking/pacha_animado_con_maracas_13303180.svg', {
  eager: true,
  query: '?url',
  import: 'default',
})
const celebrationMascot = celebrationMascots['./assets/tracking/pacha_animado_con_maracas_13303180.svg']
const progressStages = new Map([
  ['preparing', { title: '¡Tu pedido está en proceso!', mascot: cookingMascot, alt: 'Pacha cocinando con una sartén', step: 2 }],
  ['ready', { title: '¡Tu pedido está listo!', mascot: cookingMascot, alt: 'Pacha con su delantal de cocina', step: 2 }],
  ['on_the_way', { title: '¡Tu pedido está en camino!', mascot: trackingMascot, alt: '', step: 3 }],
  ['delivered', {
    title: '¡Tu pedido fue entregado!',
    mascot: celebrationMascot || trackingMascot,
    alt: celebrationMascot ? 'Pacha celebrando con maracas' : '',
    step: 3,
    delivered: true,
  }],
])

function receiptFileError(file) {
  if (!file) return ''
  const supportedType = file.type
    ? ['image/jpeg', 'image/png'].includes(file.type)
    : /\.(jpe?g|png)$/i.test(file.name)
  if (!supportedType || file.size === 0) return 'Selecciona una imagen JPG o PNG válida.'
  if (file.size > maxReceiptSize) return 'El comprobante supera los 5 MiB.'
  return ''
}

function PaymentQr({ token, order, heading }) {
  const [imageStatus, setImageStatus] = useState('loading')
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const qrUrl = paymentQrUrl(token)

  async function downloadQr() {
    setDownloading(true)
    setDownloadError('')
    try {
      const response = await fetch(qrUrl, { referrerPolicy: 'no-referrer' })
      if (!response.ok) throw new Error()
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'pachamole-qr.png'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setDownloadError('No pudimos descargar el QR. Inténtalo de nuevo.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <>
      <div className="public-tracking-qr">
        <div className="public-tracking-qr-image">
          {!order.paymentQrAvailable && <p role="status">QR de pago no disponible.</p>}
          {order.paymentQrAvailable && (imageStatus === 'error' ? (
            <div className="public-checkout-lookup">
              <p role="alert">QR de pago no disponible.</p>
              <button className="public-tracking-pill public-tracking-outline" type="button" onClick={() => {
                heading.current.focus()
                setImageStatus('loading')
              }}>Reintentar QR</button>
            </div>
          ) : (
            <>
              {imageStatus === 'loading' && <p role="status">Cargando QR de pago…</p>}
              <img
                src={qrUrl}
                alt="QR de cobro de Pachamole"
                width="220"
                height="220"
                referrerPolicy="no-referrer"
                onLoad={() => setImageStatus('loaded')}
                onError={() => setImageStatus('error')}
              />
            </>
          ))}
        </div>
        <div className="public-tracking-payment-info">
          <p>Total productos: <strong>{formatPrice(order.foodTotalMinor)}</strong></p>
          <p className="public-tracking-delivery"><b>Envío aparte (Bs 5–10):</b> Se coordina por WhatsApp y se paga al recibir.</p>
        </div>
      </div>
      {order.paymentQrAvailable && (
        <button className="public-tracking-pill public-tracking-outline" type="button"
          disabled={imageStatus !== 'loaded' || downloading} onClick={downloadQr}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" />
          </svg>
          {downloading ? 'Descargando QR…' : 'Descargar QR'}
        </button>
      )}
      {downloadError && <p role="alert">{downloadError}</p>}
    </>
  )
}

function CopyIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 5a1 1 0 0 0-1-1H6a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1" />
    </svg>
  )
}

function OrderProgress({ stage, publicId, checkoutDetails, whatsappUrl, copyLink, children }) {
  const { universityName, deliveryReference, requestedFor } = checkoutDetails ?? {}
  const requestedTime = formatBoliviaDateTime(requestedFor)

  return (
    <>
      {!stage.delivered && (
        <p className="public-tracking-schedule">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          {requestedTime ? (
            <span>Horario solicitado: <time dateTime={requestedFor}>{requestedTime}</time></span>
          ) : <span>Horario por coordinar</span>}
        </p>
      )}
      <img className="public-tracking-progress-mascot" src={stage.mascot} alt={stage.alt} />
      <div className="public-tracking-progress" role="progressbar" aria-label="Avance del pedido"
        aria-valuemin={0} aria-valuemax={3} aria-valuenow={stage.step} aria-valuetext={stage.title}
      >
        {[1, 2, 3].map((step) => <span key={step} data-filled={step <= stage.step} />)}
      </div>
      <div className="public-tracking-delivery-details">
        <strong>{publicId}</strong>
        {universityName && (
          <span>
            <span aria-hidden="true">· </span>Entrega: {universityName}
            {deliveryReference && ` (${deliveryReference})`}
          </span>
        )}
      </div>
      {copyLink}
      {whatsappUrl && (
        <a className="public-tracking-pill public-tracking-primary" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5.2 17.4 4 21l3.9-1.1a8.9 8.9 0 1 0-2.7-2.5Z" />
            <path d="M9.1 8.2c-.5-.6-1.2.2-1.2 1 0 2.6 3.9 6.4 6.5 6.4.8 0 1.6-.7 1.1-1.2l-1.8-1.1c-.4-.2-.7.2-1 .6-1.2-.5-2.3-1.6-2.9-2.9.4-.3.8-.6.6-1Z" />
          </svg>
          {stage.delivered ? 'Contactar con cocina por WhatsApp' : 'Coordina tu entrega por WhatsApp'}
        </a>
      )}
      <div className="public-tracking-progress-actions">
        {children}
        <a className="public-tracking-menu-link" href={MENU_HASH}>Volver al menú</a>
      </div>
    </>
  )
}

function OrderTracking({ token, checkoutDetails }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [copyMessage, setCopyMessage] = useState('')
  const [receiptFile, setReceiptFile] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [refreshError, setRefreshError] = useState('')
  const [receiptFeedback, setReceiptFeedback] = useState(null)
  const [showDetails, setShowDetails] = useState(false)
  const orderRequest = useRef(null)
  const backgroundRequest = useRef(null)
  const heading = useRef(null)
  const receiptInput = useRef(null)
  const actionFocus = useRef(null)

  const order = result?.order
  const stage = progressStages.get(order?.orderStatus)
  const whatsappUrl = order && trackingWhatsAppUrl(kitchenWhatsAppNumber, order.publicId)
  const awaitingPayment = order?.orderStatus === 'pending' && order.paymentStatus === 'pending'
  const reviewingPayment = order?.orderStatus === 'pending' && order.paymentStatus === 'under_review'
  const showPayment = awaitingPayment && !showDetails
  const showConfirmation = reviewingPayment && receiptFeedback?.showConfirmation && !showDetails
  const showOverview = order && !showPayment && !showConfirmation && !stage
  const autoRefresh = Boolean(order && order.orderStatus !== 'delivered' && order.paymentStatus !== 'refund_pending')
  const fileError = receiptFileError(receiptFile)
  const sendingReceipt = pendingAction === 'receipt'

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
    if (!autoRefresh) return

    async function checkOrder() {
      if (document.hidden || !navigator.onLine || orderRequest.current
        || (backgroundRequest.current && !backgroundRequest.current.signal.aborted)) return

      const controller = new AbortController()
      backgroundRequest.current = controller
      const timeout = window.setTimeout(() => controller.abort(), refreshInterval)
      try {
        const current = await fetchTrackedOrder(token, controller.signal)
        if (controller.signal.aborted) return
        setResult({ order: current })
        setRefreshError('')
        if (current?.orderStatus !== 'pending' || current.paymentStatus !== 'pending') {
          setReceiptFile(null)
          setReceiptFeedback((feedback) => current?.orderStatus === 'pending'
            && current.paymentStatus === 'under_review' && feedback?.showConfirmation ? feedback : null)
        }
      } catch {
        // Conserva el último estado confirmado y vuelve a consultar en el siguiente intervalo.
      } finally {
        window.clearTimeout(timeout)
        if (backgroundRequest.current === controller) backgroundRequest.current = null
      }
    }

    function visibilityChanged() {
      if (document.hidden) backgroundRequest.current?.abort()
      else checkOrder()
    }

    const timer = window.setInterval(checkOrder, refreshInterval)
    document.addEventListener('visibilitychange', visibilityChanged)
    window.addEventListener('online', checkOrder)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visibilityChanged)
      window.removeEventListener('online', checkOrder)
      backgroundRequest.current?.abort()
    }
  }, [autoRefresh, token])

  useEffect(() => {
    if (pendingAction || !actionFocus.current) return
    const previous = actionFocus.current
    actionFocus.current = null
    if (document.activeElement !== document.body && document.activeElement !== previous) return
    const target = previous.isConnected && !previous.disabled ? previous : receiptInput.current ?? heading.current
    target?.focus()
  }, [pendingAction])

  function retry() {
    heading.current.focus()
    setResult(null)
    setAttempt((current) => current + 1)
  }

  async function copyTrackingLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopyMessage('Enlace de seguimiento copiado.')
    } catch {
      setCopyMessage('Copia el enlace desde la barra de direcciones de tu navegador.')
    }
  }

  function openDetails(open) {
    setCopyMessage('')
    setShowDetails(open)
    requestAnimationFrame(() => heading.current?.focus())
  }

  async function refreshOrder(event) {
    if (!order || orderRequest.current) return

    backgroundRequest.current?.abort()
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
    if (!awaitingPayment || !receiptFile || fileError || orderRequest.current) return

    backgroundRequest.current?.abort()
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
      setReceiptFeedback({ showConfirmation: true })
    } catch (error) {
      if (signal.aborted) return
      let message = error.message
      if (error.status === 409 || error.uncertain) {
        try {
          const current = await fetchTrackedOrder(token, signal)
          if (signal.aborted) return
          setResult({ order: current })
          setRefreshError('')
          if (current?.paymentStatus === 'under_review' || current?.paymentStatus === 'verified') {
            setReceiptFile(null)
            return
          }
        } catch (refreshError) {
          if (signal.aborted) return
          message = `${message} ${refreshError.message}`
        }
      }
      setReceiptFeedback({ message, invalidFile: [413, 415, 422].includes(error.status) })
    } finally {
      orderRequest.current = null
      if (!signal.aborted) setPendingAction(null)
    }
  }

  const refreshButton = (
    <button className={stage ? 'public-tracking-detail-link' : undefined} type="button"
      disabled={pendingAction !== null} onClick={refreshOrder}
    >
      {pendingAction === 'refresh' ? 'Actualizando estado…' : 'Actualizar estado'}
    </button>
  )
  const refreshFeedback = (
    <>
      {pendingAction === 'refresh' && <p role="status">Actualizando estados…</p>}
      {refreshError && <p role="alert">{refreshError}</p>}
      {autoRefresh && <p className="public-checkout-help">El estado se actualiza automáticamente.</p>}
    </>
  )
  let copyLinkClass = 'public-tracking-pill public-tracking-copy'
  if (showOverview) copyLinkClass = 'public-tracking-copy'
  if (showConfirmation) copyLinkClass = 'public-tracking-pill public-tracking-outline'

  const copyLinkButton = (
    <button className={copyLinkClass}
      type="button" onClick={copyTrackingLink}
    >
      <CopyIcon />
      Copiar enlace de seguimiento
    </button>
  )
  const copyFeedback = <p className="public-checkout-help" role="status">{copyMessage}</p>
  const copyLink = (
    <div className="public-tracking-copy-link">
      {copyLinkButton}
      {copyFeedback}
    </div>
  )

  let title = stage?.title ?? 'Seguimiento del pedido'
  if (showPayment) title = 'PAGO POR QR'
  if (showConfirmation) title = '¡Comprobante recibido!'

  return (
    <div className="public-tracking">
      {showPayment && <img className="public-tracking-mascot" src={trackingMascot} width="268" height="179" alt="" />}
      <section
        className={`public-checkout-panel public-tracking-card${showConfirmation ? ' public-tracking-confirmation' : ''}`}
        aria-labelledby="tracking-title"
      >
        <header className="public-tracking-heading">
          <h1 ref={heading} id="tracking-title" tabIndex={-1} aria-live="polite">{title}</h1>
          {showPayment && <p>Escanea el código QR y sube tu comprobante</p>}
          {showConfirmation && (
            <p>
              ¡Gracias{checkoutDetails?.name ? `, ${checkoutDetails.name}` : ''}! Recibimos el comprobante de tu pedido
              {checkoutDetails?.universityName ? ` para ${checkoutDetails.universityName}` : ''}.
            </p>
          )}
        </header>
        {!result && <p role="status">Consultando pedido…</p>}
        {result?.error && (
          <div className="public-checkout-lookup">
            <p role="alert">{result.error}</p>
            <button type="button" onClick={retry}>Reintentar</button>
          </div>
        )}
        {order === null && <p role="status">Pedido no encontrado.</p>}
        {showPayment && <PaymentQr token={token} order={order} heading={heading} />}
        {stage && (
          <OrderProgress stage={stage} publicId={order.publicId} checkoutDetails={checkoutDetails} whatsappUrl={whatsappUrl}
            copyLink={copyLink}
          >
            {refreshButton}
            {refreshFeedback}
          </OrderProgress>
        )}
        {stage?.delivered && <OrderReviewForm token={token} alreadySubmitted={order.reviewSubmitted} />}
        {showConfirmation && (
          <>
            <p className="public-tracking-review-status" role="status">{paymentLabels.get(order.paymentStatus)}</p>
            <img className="public-tracking-celebration" src={celebrationMascot || trackingMascot} width="230" height="200"
              alt={celebrationMascot ? 'Pacha celebrando con maracas' : ''}
            />
            <div className="public-tracking-confirmation-actions">
              <p className="public-tracking-confirmation-id">ID del pedido <strong>{order.publicId}</strong></p>
              {copyLink}
              <p className="public-tracking-confirmation-help">Guarda el enlace para consultar tu pedido después.</p>
              <button type="button" className="public-tracking-pill public-tracking-primary" onClick={() => openDetails(true)}>
                Ver estado de mi pedido <span aria-hidden="true">→</span>
              </button>
            </div>
          </>
        )}
        {showOverview && (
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

            {reviewingPayment && (
              <p className="public-tracking-review-status" role="status">
                Recibimos tu comprobante. Estamos verificando el pago.
              </p>
            )}

            <div className="public-tracking-utilities">
              <div className="public-checkout-actions public-tracking-actions">
                {refreshButton}
                {copyLinkButton}
              </div>
              {copyFeedback}
              {refreshFeedback}
            </div>

            {awaitingPayment && (
              <button type="button" className="public-tracking-pill public-tracking-outline" disabled={pendingAction !== null}
                onClick={() => openDetails(false)}
              >
                Volver al pago por QR
              </button>
            )}
          </>
        )}
        {showPayment && (
          <form className="public-tracking-receipt" onSubmit={submitReceipt}>
            <label className="public-tracking-dropzone" htmlFor="order-receipt">
              <input
                ref={receiptInput}
                id="order-receipt"
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                disabled={sendingReceipt}
                aria-labelledby="order-receipt-label"
                aria-invalid={Boolean(fileError || receiptFeedback?.invalidFile)}
                aria-describedby={[
                  'order-receipt-help',
                  receiptFile && 'order-receipt-filename',
                  fileError && 'order-receipt-error',
                  receiptFeedback?.message && 'order-receipt-feedback',
                ].filter(Boolean).join(' ')}
                onChange={(event) => {
                  setReceiptFile(event.target.files[0] ?? null)
                  setReceiptFeedback(null)
                }}
              />
              <svg width="40" height="40" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 7H7a3 3 0 0 0-3 3v15a3 3 0 0 0 3 3h15a3 3 0 0 0 3-3V14M4 23l6-6 5 5 4-4 6 6M24 11V3m-4 4 4-4 4 4" />
                <circle cx="11" cy="12" r="1.5" />
              </svg>
              <strong id="order-receipt-label">SUBIR CAPTURA DE PAGO</strong>
              <span>{receiptFile ? 'Haz clic para cambiar el comprobante' : 'Haz clic para adjuntar comprobante'}</span>
              <small id="order-receipt-help">(JPG, PNG o captura de pantalla) · Hasta 5 MiB</small>
              {receiptFile && <span id="order-receipt-filename" className="public-tracking-filename">{receiptFile.name}</span>}
            </label>
            {fileError && <p id="order-receipt-error" role="alert">{fileError}</p>}
            <button type="submit" className="public-tracking-pill public-tracking-primary"
              disabled={pendingAction !== null || !receiptFile || Boolean(fileError)}
            >
              {sendingReceipt ? 'Enviando comprobante…' : receiptFeedback?.message ? 'Reintentar envío' : 'Enviar comprobante'}
            </button>
            {sendingReceipt && <p role="status">Enviando comprobante…</p>}
          </form>
        )}
        {receiptFeedback?.message && !reviewingPayment && (
          <p id="order-receipt-feedback" role="alert">{receiptFeedback.message}</p>
        )}
        {showPayment && (
          <button type="button" className="public-tracking-detail-link" disabled={pendingAction !== null} onClick={() => openDetails(true)}>
            Ver estado de mi pedido <span aria-hidden="true">→</span>
          </button>
        )}
        {whatsappUrl && showOverview && (
          <div className="public-checkout-actions public-tracking-actions">
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">Contactar con cocina por WhatsApp</a>
          </div>
        )}
      </section>
    </div>
  )
}

export default OrderTracking
