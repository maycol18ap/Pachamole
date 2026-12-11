import { useCallback, useEffect, useRef, useState } from 'react'
import { formatPrice } from './cart.js'
import { orderLabels, paymentLabels } from './order-status.js'
import { fetchAdminOrders, fetchAdminReceipt, loginAdmin, logoutAdmin, updateAdminOrder } from './services/admin.js'
import { adminWhatsAppUrl } from './whatsapp.js'

const initialQuery = { view: 'active', orderStatus: '', paymentStatus: '', limit: 20, offset: 0 }
const loginRequired = 'Inicia sesión para consultar los pedidos.'
const deliveryTime = new Intl.DateTimeFormat('es-BO', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz',
})
const deliveryLabels = new Map([['walking', 'A pie'], ['external', 'Mototaxi externo']])
const nextOrderStep = {
  pending: ['preparing', 'Iniciar preparación'],
  scheduled: ['preparing', 'Iniciar preparación'],
  preparing: ['ready', 'Marcar listo'],
  on_the_way: ['delivered', 'Marcar entregado'],
}
const attentionPayments = new Set(['issue', 'refund_pending'])

export function AdminLogin({ notice, onLogin }) {
  const request = useRef(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => () => request.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError(null)
    try {
      await loginAdmin(fields.get('username'), fields.get('password'), controller.signal)
      if (!controller.signal.aborted) onLogin()
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) {
        form.elements.password.value = ''
        setPending(false)
      }
    }
  }

  return (
    <form className="checkout-form" onSubmit={submit}>
      <p role="status">{notice}</p>
      <div className="checkout-field">
        <label htmlFor="admin-username">Usuario</label>
        <input id="admin-username" name="username" autoComplete="username" required />
      </div>
      <div className="checkout-field">
        <label htmlFor="admin-password">Contraseña</label>
        <input id="admin-password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="checkout-actions">
        <button type="submit" disabled={pending}>{pending ? 'Iniciando sesión…' : 'Iniciar sesión'}</button>
      </div>
    </form>
  )
}

function StatusFilter({ name, title, labels, value, onChange, disabled }) {
  return (
    <div className="checkout-field">
      <label htmlFor={name}>{title}</label>
      <select id={name} value={value} disabled={disabled} onChange={(event) => onChange({ [name]: event.target.value })}>
        <option value="">Todos</option>
        {[...labels].map(([status, label]) => <option key={status} value={status}>{label}</option>)}
      </select>
    </div>
  )
}

function AttentionNotice({ count, onChange, disabled }) {
  return (
    <aside className="checkout-notice">
      <p role="status">{count === 1 ? '1 pedido requiere atención' : `${count} pedidos requieren atención`}</p>
      <div className="checkout-actions">
        <button type="button" disabled={disabled} onClick={() => onChange({ view: 'history', orderStatus: '', paymentStatus: 'refund_pending' })}>
          Reembolsos en historial
        </button>
        <button type="button" disabled={disabled} onClick={() => onChange({ view: 'active', orderStatus: '', paymentStatus: 'issue' })}>
          Incidencias en activos
        </button>
        <button type="button" disabled={disabled} onClick={() => onChange({ view: 'history', orderStatus: '', paymentStatus: 'issue' })}>
          Incidencias en historial
        </button>
      </div>
    </aside>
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
    <dialog className="admin-receipt" ref={dialog} aria-labelledby="receipt-title" onCancel={(event) => {
      event.preventDefault()
      close()
    }}>
      <h2 id="receipt-title">Comprobante de {order.publicId}</h2>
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
      <button ref={closeButton} type="button" onClick={close}>Cerrar comprobante</button>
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
    <form className="checkout-form" onSubmit={submit}>
      <label className="checkout-field">
        Importe acreditado en bolivianos
        <input name="creditedAmount" type="number" min="0" max="21474836.47" step="0.01" required disabled={disabled} />
      </label>
      <label className="checkout-field">
        Referencia bancaria (si está disponible)
        <input name="bankReference" maxLength={120} disabled={disabled} />
      </label>
      <label>
        <input name="confirmedInBank" type="checkbox" required disabled={disabled} /> Confirmo que cotejé el abono en banca.
      </label>
      <div className="checkout-actions">
        <button type="submit" disabled={disabled}>{pending ? 'Verificando abono…' : 'Verificar abono'}</button>
      </div>
    </form>
  )
}

function DeliveryActions({ savedMethod, disabled, pendingResource, onChange }) {
  const [method, setMethod] = useState(savedMethod)

  return (
    <form className="checkout-form" onSubmit={(event) => {
      event.preventDefault()
      if (disabled || !method || method === savedMethod) return
      onChange('delivery', { method })
    }}>
      <label className="checkout-field">
        Método de entrega
        <select value={method} onChange={(event) => setMethod(event.target.value)} required disabled={disabled}>
          <option value="">Elige un método</option>
          {[...deliveryLabels].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <div className="checkout-actions">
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

function OrderCard({ order, onOpen, onChange, action, disabled }) {
  const card = useRef(null)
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
    if (document.activeElement !== document.body && document.activeElement !== previous) return
    const target = previous.isConnected && !previous.disabled ? previous : heading.current
    target.focus()
  }, [action])

  function runAction(resource, data) {
    const focused = document.activeElement
    if (card.current.contains(focused)) actionFocus.current = focused
    onChange(resource, data)
  }

  return (
    <li ref={card} className="product-card">
      <h2 ref={heading} tabIndex={-1}>{order.publicId}</h2>
      <dl>
        <dt>Estado del pedido</dt>
        <dd aria-live="polite">{orderLabels.get(orderStatus)}</dd>
        <dt>Estado del pago</dt>
        <dd aria-live="polite">{paymentLabels.get(paymentStatus) ?? 'Sin registro de pago'}</dd>
        <dt>Entrega (hora de Bolivia)</dt>
        <dd><time dateTime={order.requestedFor}>{deliveryTime.format(new Date(order.requestedFor))}</time></dd>
        {savedMethod && <><dt>Método coordinado</dt><dd>{deliveryLabels.get(savedMethod)}</dd></>}
        <dt>Contacto</dt>
        <dd>{order.customer.name} · {order.customer.phone}</dd>
        <dt>Universidad y referencia</dt>
        <dd>{{ udi: 'UDI', univalle: 'Univalle', ucebol: 'UCEBOL' }[order.universityId]} · {order.deliveryReference}</dd>
        {order.notes && <><dt>Observaciones</dt><dd>{order.notes}</dd></>}
        <dt>Total de comida</dt>
        <dd className="product-price">{formatPrice(order.foodTotalMinor)}</dd>
      </dl>
      {order.items.length > 0 && (
        <ul>
          {order.items.map((item) => (
            <li key={item.productId}>{item.quantity} × {item.name} · {formatPrice(item.lineTotalMinor)}</li>
          ))}
        </ul>
      )}
      {order.receipts.length > 0 && (
        <button type="button" onClick={(event) => onOpen({ order, opener: event.currentTarget })}>
          Abrir último comprobante
        </button>
      )}
      {whatsappUrl && (
        <a className="catalog-button" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
          Contactar por WhatsApp
        </a>
      )}
      {canVerify && <PaymentVerification disabled={disabled} pending={pendingResource === 'payment'} onChange={runAction} />}
      {nextStatus && (
        <button type="button" disabled={disabled || (nextStatus === 'preparing' && paymentStatus !== 'verified')}
          onClick={() => runAction('status', { orderStatus: nextStatus })}>
          {pendingResource === 'status' ? 'Guardando estado…' : nextLabel}
        </button>
      )}
      {orderStatus === 'ready' && (
        <DeliveryActions key={savedMethod} savedMethod={savedMethod} disabled={disabled}
          pendingResource={pendingResource} onChange={runAction} />
      )}
      {action?.pending && <p role="status">Guardando cambio…</p>}
      {action?.error && <p role="alert">{action.error}</p>}
      {action?.saved && <p role="status">Cambio guardado.</p>}
    </li>
  )
}

function OrdersPanel({ onSessionEnd }) {
  const [query, setQuery] = useState(initialQuery)
  const [result, setResult] = useState(null)
  const [attentionCount, setAttentionCount] = useState(null)
  const [preview, setPreview] = useState(null)
  const [logout, setLogout] = useState(null)
  const [action, setAction] = useState(null)
  const logoutRequest = useRef(null)
  const orderRequest = useRef(null)
  const results = useRef(null)
  const current = result?.query === query ? result : null
  const saving = Boolean(action?.pending)
  const controlsDisabled = saving || Boolean(logout?.pending)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    queueMicrotask(async () => {
      if (signal.aborted) return
      try {
        const page = await fetchAdminOrders(query, signal)
        if (signal.aborted) return
        setAttentionCount(page.attentionCount)
        setResult({ query, page })
      } catch (cause) {
        if (signal.aborted) return
        if (cause.status === 401) onSessionEnd()
        else setResult({ query, error: cause.message })
      }
    })
    return () => controller.abort()
  }, [query, onSessionEnd])

  useEffect(() => () => {
    logoutRequest.current?.abort()
    orderRequest.current?.abort()
  }, [])

  function changeFilters(filters) {
    if (orderRequest.current || logoutRequest.current) return
    setPreview(null)
    setAction(null)
    setQuery({ ...query, offset: 0, ...filters })
  }

  async function changeOrder(order, resource, data) {
    if (orderRequest.current || logoutRequest.current) return
    const controller = new AbortController()
    const { signal } = controller
    orderRequest.current = controller
    setAction({ id: order.id, resource, pending: true })
    try {
      const confirmed = await updateAdminOrder(order.id, resource, data, signal)
      if (signal.aborted) return
      const changes = resource === 'delivery'
        ? { delivery: { method: confirmed.method, coordinationNotes: confirmed.coordinationNotes } }
        : { orderStatus: confirmed.orderStatus, paymentStatus: confirmed.paymentStatus }
      setResult(({ page, ...previous }) => ({
        ...previous,
        page: { ...page, orders: page.orders.map((row) => row.id === order.id ? { ...row, ...changes } : row) },
      }))
      if (resource !== 'delivery') {
        const delta = Number(attentionPayments.has(changes.paymentStatus)) - Number(attentionPayments.has(order.paymentStatus))
        setAttentionCount((count) => Math.max(0, count + delta))
      }
      setAction({ id: order.id, saved: true })
    } catch (cause) {
      if (signal.aborted) return
      if (cause.status === 401) onSessionEnd(cause.message)
      else setAction({ id: order.id, error: cause.details?.map(({ message }) => message).join(' ') || cause.message })
    } finally {
      orderRequest.current = null
    }
  }

  function changePage(filters) {
    results.current.focus()
    changeFilters(filters)
  }

  function closePreview() {
    preview.opener.focus()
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
      else setLogout({ error: cause.message })
    } finally {
      logoutRequest.current = null
    }
  }

  return (
    <div className="admin-orders">
      {attentionCount !== null && (
        <>
          <div className="checkout-actions">
            <button type="button" onClick={endSession} disabled={controlsDisabled}>
              {logout?.pending ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </button>
            <button type="button" onClick={() => changeFilters({})} disabled={controlsDisabled}>Actualizar pedidos</button>
            <a href="#/admin/productos">Productos</a>
            <a href="#/admin/publicidad">Publicidad de Inicio</a>
            {logout?.error && <p role="alert">{logout.error}</p>}
          </div>
          {attentionCount > 0 && <AttentionNotice count={attentionCount} onChange={changeFilters} disabled={controlsDisabled} />}
          <div className="checkout-actions" role="group" aria-label="Vista de pedidos">
            <button type="button" aria-pressed={query.view === 'active'} disabled={controlsDisabled}
              onClick={() => changeFilters({ view: 'active', orderStatus: '', paymentStatus: '' })}>Activos</button>
            <button type="button" aria-pressed={query.view === 'history'} disabled={controlsDisabled}
              onClick={() => changeFilters({ view: 'history', orderStatus: '', paymentStatus: '' })}>Historial</button>
          </div>
          <div className="checkout-actions">
            <StatusFilter name="orderStatus" title="Estado del pedido" labels={orderLabels}
              value={query.orderStatus} onChange={changeFilters} disabled={controlsDisabled} />
            <StatusFilter name="paymentStatus" title="Estado del pago" labels={paymentLabels}
              value={query.paymentStatus} onChange={changeFilters} disabled={controlsDisabled} />
          </div>
        </>
      )}
      <div ref={results} className="admin-order-results" role="region" aria-label="Resultados de pedidos" tabIndex={-1}>
        {!current && <p role="status">Consultando pedidos…</p>}
        {current?.error && (
          <div className="checkout-actions">
            <p role="alert">{current.error}</p>
            <button type="button" disabled={controlsDisabled} onClick={() => changePage({ offset: query.offset })}>Reintentar</button>
          </div>
        )}
        {current?.page && (
          <>
            {current.page.orders.length === 0 ? <p role="status">No hay pedidos para esta vista y filtros.</p> : (
              <ul className="product-list">
                {current.page.orders.map((order) => (
                  <OrderCard key={order.id} order={order} onOpen={setPreview}
                    onChange={(resource, data) => changeOrder(order, resource, data)}
                    action={action?.id === order.id ? action : null} disabled={controlsDisabled} />
                ))}
              </ul>
            )}
            {(query.offset > 0 || current.page.nextOffset !== null) && (
              <nav className="checkout-actions" aria-label="Paginación de pedidos">
                <button type="button" disabled={controlsDisabled || query.offset === 0}
                  onClick={() => changePage({ offset: query.offset - query.limit })}>Anterior</button>
                <span>Página {query.offset / query.limit + 1}</span>
                <button type="button" disabled={controlsDisabled || current.page.nextOffset === null}
                  onClick={() => changePage({ offset: current.page.nextOffset })}>Siguiente</button>
              </nav>
            )}
          </>
        )}
      </div>
      {preview && <ReceiptPreview order={preview.order} onClose={closePreview} onSessionEnd={onSessionEnd} />}
    </div>
  )
}

export default function AdminOrders() {
  const [loginNotice, setLoginNotice] = useState(null)
  const heading = useRef(null)
  const previousNotice = useRef(loginNotice)
  const endSession = useCallback((notice = loginRequired) => setLoginNotice(notice), [])

  useEffect(() => {
    if (previousNotice.current === loginNotice) return
    previousNotice.current = loginNotice
    heading.current.focus()
  }, [loginNotice])

  return (
    <main className="catalog">
      <h1 ref={heading} tabIndex={-1}>Administración de pedidos</h1>
      {loginNotice ? <AdminLogin notice={loginNotice} onLogin={() => setLoginNotice(null)} />
        : <OrdersPanel onSessionEnd={endSession} />}
    </main>
  )
}
