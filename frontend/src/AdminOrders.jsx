import { useCallback, useEffect, useRef, useState } from 'react'
import AdminConsole from './admin/AdminConsole.jsx'
import AdminLogin from './admin/AdminLogin.jsx'
import OrderQueueView from './admin-orders/OrderQueueView.jsx'
import { deliveryTime, universityLabels } from './admin-orders/order-display.js'
import { ordersRefreshInterval, watchAdminOrderUpdates } from './admin-orders/order-updates.js'
import { formatPrice } from './cart.js'
import { orderLabels, paymentLabels } from './order-status.js'
import { fetchAdminOrders, fetchAdminReceipt, logoutAdmin, updateAdminOrder } from './services/admin.js'
import { adminWhatsAppUrl } from './whatsapp.js'

const initialQuery = { view: 'active', orderStatus: '', paymentStatus: '', limit: 20, offset: 0 }
const loginRequired = 'Inicia sesión para consultar los pedidos.'
const deliveryLabels = new Map([['walking', 'A pie'], ['external', 'Mototaxi externo']])
const nextOrderStep = {
  pending: ['preparing', 'Iniciar preparación'],
  scheduled: ['preparing', 'Iniciar preparación'],
  preparing: ['ready', 'Marcar listo'],
  on_the_way: ['delivered', 'Marcar entregado'],
}

function StatusFilter({ name, title, labels, value, onChange, disabled }) {
  return (
    <div className="admin-field">
      <label htmlFor={name}>{title}</label>
      <select id={name} value={value} disabled={disabled} onChange={(event) => onChange({ [name]: event.target.value })}>
        <option value="">Todos</option>
        {[...labels].map(([status, label]) => <option key={status} value={status}>{label}</option>)}
      </select>
    </div>
  )
}

function ReceiptPreview({ order, onClose, onSessionEnd }) {
  const dialog = useRef(null)
  const closeButton = useRef(null)
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const { id, receipts: [receipt] } = order

  useEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let url
    async function load() {
      try {
        const image = await fetchAdminReceipt(id, receipt.receiptId, controller.signal)
        if (controller.signal.aborted) return
        url = URL.createObjectURL(image)
        setResult({ url })
      } catch (cause) {
        if (controller.signal.aborted) return
        if (cause.status === 401) onSessionEnd()
        else setResult({ error: cause.message })
      }
    }
    queueMicrotask(() => { if (!controller.signal.aborted) load() })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, receipt.receiptId, attempt, onSessionEnd])

  function close() {
    dialog.current.close()
    onClose()
  }

  return (
    <dialog className="admin-dialog admin-receipt" ref={dialog} aria-labelledby="receipt-title" onCancel={(event) => {
      event.preventDefault()
      close()
    }}>
      <header className="admin-surface-heading">
        <h2 id="receipt-title">Comprobante de {order.publicId}</h2>
        <button ref={closeButton} type="button" autoFocus onClick={close}>Cerrar comprobante</button>
      </header>
      <div className="admin-surface-content">
        {!result && <p role="status">Abriendo comprobante…</p>}
        {result?.error && (
          <>
            <p role="alert">{result.error}</p>
            <button type="button" onClick={() => {
              closeButton.current.focus()
              setResult(null)
              setAttempt((current) => current + 1)
            }}>Reintentar comprobante</button>
          </>
        )}
        {result?.url && (
          <img
            src={result.url}
            alt={`Comprobante de pago de ${order.publicId}`}
            onError={() => setResult({ error: 'No pudimos mostrar la imagen del comprobante.' })}
          />
        )}
      </div>
    </dialog>
  )
}

function PaymentVerification({ disabled, pending, onChange }) {
  function submit(event) {
    event.preventDefault()
    if (disabled) return
    const fields = new FormData(event.currentTarget)
    onChange('payment', {
      paymentStatus: 'verified',
      creditedAmountMinor: Math.round(Number(fields.get('creditedAmount')) * 100),
      bankReference: fields.get('bankReference').trim() || null,
    })
  }

  return (
    <form className="admin-form" onSubmit={submit}>
      <label className="admin-field">
        Importe acreditado en bolivianos
        <input name="creditedAmount" type="number" min="0" max="21474836.47" step="0.01" required disabled={disabled} />
      </label>
      <label className="admin-field">
        Referencia bancaria (si está disponible)
        <input name="bankReference" maxLength={120} disabled={disabled} />
      </label>
      <label>
        <input name="confirmedInBank" type="checkbox" required disabled={disabled} /> Confirmo que cotejé el abono en banca.
      </label>
      <div className="admin-console-actions">
        <button type="submit" className="admin-primary" disabled={disabled}>{pending ? 'Verificando abono…' : 'Verificar abono'}</button>
      </div>
    </form>
  )
}

function DeliveryActions({ savedMethod, disabled, pendingResource, onChange }) {
  const [method, setMethod] = useState(savedMethod)

  return (
    <form className="admin-form" onSubmit={(event) => {
      event.preventDefault()
      if (disabled || !method || method === savedMethod) return
      onChange('delivery', { method })
    }}>
      <label className="admin-field">
        Método de entrega
        <select value={method} onChange={(event) => setMethod(event.target.value)} required disabled={disabled}>
          <option value="">Elige un método</option>
          {[...deliveryLabels].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <div className="admin-console-actions">
        <button type="submit" disabled={disabled || !method || method === savedMethod}>
          {pendingResource === 'delivery' ? 'Coordinando entrega…' : 'Coordinar entrega'}
        </button>
        <button type="button" disabled={disabled || !savedMethod || method !== savedMethod}
          onClick={() => onChange('status', { orderStatus: 'on_the_way' })}>
          {pendingResource === 'status' ? 'Despachando…' : 'Despachar'}
        </button>
      </div>
    </form>
  )
}

function OrderDetail({ order, onOpen, onClose, onChange, action, disabled }) {
  const dialog = useRef(null)
  const heading = useRef(null)
  const actionFocus = useRef(null)
  const { orderStatus, paymentStatus } = order
  const canVerify = !['delivered', 'cancelled'].includes(orderStatus) && ['under_review', 'issue'].includes(paymentStatus)
  const [nextStatus, nextLabel] = nextOrderStep[orderStatus] ?? []
  const savedMethod = deliveryLabels.has(order.delivery?.method) ? order.delivery.method : ''
  const whatsappUrl = adminWhatsAppUrl(order)
  const pendingResource = action?.pending ? action.resource : null

  useEffect(() => {
    if (action?.pending || !actionFocus.current) return
    const previous = actionFocus.current
    actionFocus.current = null
    const focused = document.activeElement
    if (focused !== document.body && focused !== dialog.current && focused !== previous) return
    const target = previous.isConnected && !previous.disabled ? previous : heading.current
    target.focus()
  }, [action])

  function runAction(resource, data) {
    const focused = document.activeElement
    if (dialog.current.contains(focused)) actionFocus.current = focused
    onChange(resource, data)
  }

  useEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
    heading.current.focus()
  }, [])

  function close() {
    dialog.current.close()
    onClose()
  }

  return (
    <dialog
      ref={dialog}
      className="admin-dialog admin-detail"
      aria-labelledby="admin-order-detail-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div>
        <header className="admin-surface-heading">
          <h2 ref={heading} id="admin-order-detail-title" className="admin-detail-code" tabIndex={-1}>{order.publicId}</h2>
          <button type="button" onClick={close}>Cerrar detalle</button>
        </header>
        <div className="admin-surface-content admin-detail-body">
          <dl className="admin-detail-facts">
            <div>
              <dt>Estado del pedido</dt>
              <dd className="admin-badge" data-order={orderStatus} aria-live="polite">{orderLabels.get(orderStatus)}</dd>
            </div>
            <div>
              <dt>Estado del pago</dt>
              <dd className="admin-badge" data-payment={paymentStatus} aria-live="polite">
                {paymentLabels.get(paymentStatus) ?? 'Sin registro de pago'}
              </dd>
            </div>
            <div>
              <dt>Entrega (hora de Bolivia)</dt>
              <dd><time dateTime={order.requestedFor}>{deliveryTime.format(new Date(order.requestedFor))}</time></dd>
            </div>
            {savedMethod && (
              <div><dt>Método coordinado</dt><dd>{deliveryLabels.get(savedMethod)}</dd></div>
            )}
            <div><dt>Contacto</dt><dd>{order.customer.name} · {order.customer.phone}</dd></div>
            <div className="admin-detail-wide">
              <dt>Universidad y referencia</dt>
              <dd>{universityLabels[order.universityId]} · {order.deliveryReference}</dd>
            </div>
            {order.notes && <div className="admin-detail-wide"><dt>Observaciones</dt><dd>{order.notes}</dd></div>}
          </dl>
          <div className="admin-detail-panel">
            <h3>Productos del pedido</h3>
            {order.items.length > 0 && (
              <ul className="admin-detail-items" role="list">
                {order.items.map((item) => (
                  <li key={item.productId}>
                    <span>{item.quantity} × {item.name}</span>
                    <span className="admin-resource-price">{formatPrice(item.lineTotalMinor)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="admin-detail-total">
              <strong>Total de comida</strong><strong className="admin-resource-price">{formatPrice(order.foodTotalMinor)}</strong>
            </p>
          </div>
          {(order.receipts.length > 0 || whatsappUrl) && (
            <div className="admin-console-actions">
              {order.receipts.length > 0 && (
                <button type="button" onClick={(event) => onOpen({ order, opener: event.currentTarget })}>
                  Abrir último comprobante
                </button>
              )}
              {whatsappUrl && (
                <a className="admin-button" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  Contactar por WhatsApp
                </a>
              )}
            </div>
          )}
          {canVerify && (
            <div className="admin-detail-panel">
              <h3>Verificación del abono</h3>
              <PaymentVerification disabled={disabled} pending={pendingResource === 'payment'} onChange={runAction} />
            </div>
          )}
          {nextStatus && (
            <div className="admin-console-actions">
              <button type="button" className="admin-primary"
                disabled={disabled || (nextStatus === 'preparing' && paymentStatus !== 'verified')}
                onClick={() => runAction('status', { orderStatus: nextStatus })}>
                {pendingResource === 'status' ? 'Guardando estado…' : nextLabel}
              </button>
            </div>
          )}
          {orderStatus === 'ready' && (
            <div className="admin-detail-panel">
              <h3>Coordinación de entrega</h3>
              <DeliveryActions key={savedMethod} savedMethod={savedMethod} disabled={disabled}
                pendingResource={pendingResource} onChange={runAction} />
            </div>
          )}
          {action?.pending && <p role="status">Guardando cambio…</p>}
          {action?.error && <p role="alert">{action.error}</p>}
          {action?.saved && <p role="status">Cambio guardado.</p>}
        </div>
      </div>
    </dialog>
  )
}

function OrdersPanel({ onSessionEnd }) {
  const [query, setQuery] = useState(initialQuery)
  const [result, setResult] = useState(null)
  const [attentionCount, setAttentionCount] = useState(null)
  const [selection, setSelection] = useState(null)
  const [preview, setPreview] = useState(null)
  const [logout, setLogout] = useState(null)
  const [action, setAction] = useState(null)
  const logoutRequest = useRef(null)
  const orderRequest = useRef(null)
  const refreshOrders = useRef(null)
  const listRevision = useRef(0)
  const results = useRef(null)
  const current = result?.query === query ? result : null
  const selectedId = selection?.order.id
  const selectedOrder = current?.page?.orders.find(({ id }) => id === selectedId) ?? selection?.order
  const detailOpener = selection?.opener
  const saving = Boolean(action?.pending)
  const controlsDisabled = saving || Boolean(logout?.pending)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let loading = false
    let pending = false
    let hasPage = false
    let retryTimer

    async function refresh() {
      if (signal.aborted) return
      pending = true
      if (loading || orderRequest.current || logoutRequest.current) return
      pending = false
      loading = true
      window.clearTimeout(retryTimer)
      const revision = listRevision.current
      try {
        const page = await fetchAdminOrders(query, AbortSignal.any([signal, AbortSignal.timeout(12_000)]))
        if (signal.aborted) return
        if (listRevision.current !== revision) {
          pending = true
          return
        }
        hasPage = true
        setAttentionCount(page.attentionCount)
        setResult({ query, page })
      } catch (cause) {
        if (signal.aborted) return
        if (cause.status === 401) {
          pending = false
          onSessionEnd()
          return
        }
        if (!hasPage) setResult({ query, error: cause.message })
        if (!document.hidden) retryTimer = window.setTimeout(refresh, ordersRefreshInterval)
      } finally {
        loading = false
        if (pending) queueMicrotask(refresh)
      }
    }

    refreshOrders.current = refresh
    queueMicrotask(refresh)
    return () => {
      refreshOrders.current = null
      controller.abort()
      window.clearTimeout(retryTimer)
    }
  }, [query, onSessionEnd])

  useEffect(() => watchAdminOrderUpdates(() => refreshOrders.current?.(), onSessionEnd), [onSessionEnd])

  useEffect(() => () => {
    logoutRequest.current?.abort()
    orderRequest.current?.abort()
  }, [])

  function changeFilters(filters) {
    if (orderRequest.current || logoutRequest.current) return
    setSelection(null)
    setPreview(null)
    setAction(null)
    setQuery({ ...query, offset: 0, ...filters })
  }

  async function changeOrder(order, resource, data) {
    if (orderRequest.current || logoutRequest.current) return
    const controller = new AbortController()
    const { signal } = controller
    orderRequest.current = controller
    listRevision.current += 1
    setAction({ id: order.id, resource, pending: true })
    try {
      const confirmed = await updateAdminOrder(order.id, resource, data, signal)
      if (signal.aborted) return
      const changes = resource === 'delivery'
        ? { delivery: { method: confirmed.method, coordinationNotes: confirmed.coordinationNotes } }
        : { orderStatus: confirmed.orderStatus, paymentStatus: confirmed.paymentStatus }
      setSelection((selected) => selected?.order.id === order.id
        ? { ...selected, order: { ...order, ...changes } }
        : selected)
      setResult((snapshot) => snapshot?.query === query && snapshot.page
        ? { ...snapshot, page: { ...snapshot.page, orders: snapshot.page.orders.map((item) => (
          item.id === order.id ? { ...item, ...changes } : item
        )) } }
        : snapshot)
      setAction({ id: order.id, saved: true })
    } catch (cause) {
      if (signal.aborted) return
      if (cause.status === 401) onSessionEnd(cause.message)
      else setAction({ id: order.id, error: cause.details?.map(({ message }) => message).join(' ') || cause.message })
    } finally {
      orderRequest.current = null
      if (!signal.aborted) refreshOrders.current?.()
    }
  }

  function changePage(offset) {
    results.current.focus()
    changeFilters({ offset })
  }

  function closeDetail() {
    const target = detailOpener.isConnected
      ? detailOpener
      : results.current.querySelector('button[aria-expanded="true"]') ?? results.current
    target.focus()
    setSelection(null)
  }

  function closePreview() {
    const target = preview.opener.isConnected ? preview.opener : results.current
    target.focus()
    setPreview(null)
  }

  async function endSession() {
    if (logoutRequest.current || orderRequest.current) return
    const controller = new AbortController()
    logoutRequest.current = controller
    setLogout({ pending: true })
    try {
      await logoutAdmin(controller.signal)
      if (!controller.signal.aborted) onSessionEnd('Sesión cerrada. Inicia sesión para consultar los pedidos.')
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else {
        setLogout({ error: cause.message })
        queueMicrotask(() => refreshOrders.current?.())
      }
    } finally {
      logoutRequest.current = null
    }
  }

  return (
    <AdminConsole section="orders" logout={logout} onLogout={endSession} disabled={controlsDisabled}
      actions={
        <button type="button" disabled={controlsDisabled} onClick={() => changeFilters({})}>Actualizar pedidos</button>
      }
      filters={(
        <div className="admin-console-filters" role="group" aria-label="Filtros de pedidos">
          <StatusFilter name="orderStatus" title="Estado del pedido" labels={orderLabels}
            value={query.orderStatus} onChange={changeFilters} disabled={controlsDisabled} />
          <StatusFilter name="paymentStatus" title="Estado del pago" labels={paymentLabels}
            value={query.paymentStatus} onChange={changeFilters} disabled={controlsDisabled} />
        </div>
      )}>
      <OrderQueueView query={query} result={current} results={results} attentionCount={attentionCount}
        disabled={controlsDisabled} onChange={changeFilters} onChangePage={changePage}
        selectedId={selectedId} onSelect={(order, opener) => setSelection({ order, opener })}
        onOpenReceipt={setPreview} />
      {selectedOrder && (
        <OrderDetail key={selectedOrder.id} order={selectedOrder} onOpen={setPreview} onClose={closeDetail}
          onChange={(resource, data) => changeOrder(selectedOrder, resource, data)}
          action={action?.id === selectedOrder.id ? action : null} disabled={controlsDisabled} />
      )}
      {preview && <ReceiptPreview order={preview.order} onClose={closePreview} onSessionEnd={onSessionEnd} />}
    </AdminConsole>
  )
}

export default function AdminOrders() {
  const [loginNotice, setLoginNotice] = useState(null)
  const endSession = useCallback((notice = loginRequired) => setLoginNotice(notice), [])

  if (loginNotice) {
    return <AdminLogin title="Administración de pedidos" notice={loginNotice} onLogin={() => setLoginNotice(null)} />
  }

  return <OrdersPanel onSessionEnd={endSession} />
}
