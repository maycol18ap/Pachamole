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
  const [result, setResult] = useState(null)
  const { id, receipts: [receipt] } = order

  useEffect(() => {
    const element = dialog.current
    element.showModal()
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
      element.close()
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, receipt.receiptId, onSessionEnd])

  return (
    <dialog className="admin-receipt" ref={dialog} aria-labelledby="receipt-title" onCancel={(event) => {
      event.preventDefault()
      onClose()
    }}>
      <h2 id="receipt-title">Comprobante de {order.publicId}</h2>
      {!result && <p role="status">Abriendo comprobante…</p>}
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.url && <img src={result.url} alt={`Comprobante de pago de ${order.publicId}`} />}
      <button type="button" onClick={onClose}>Cerrar comprobante</button>
    </dialog>
  )
}

function PaymentVerification({ disabled, onChange }) {
  function submit(event) {
    event.preventDefault()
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
        <button type="submit" disabled={disabled}>Verificar abono</button>
      </div>
    </form>
  )
}

function DeliveryActions({ savedMethod, disabled, onChange }) {
  const [method, setMethod] = useState(savedMethod)

  return (
    <form className="checkout-form" onSubmit={(event) => {
      event.preventDefault()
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
        <button type="submit" disabled={disabled || !method || method === savedMethod}>Coordinar entrega</button>
        <button type="button" disabled={disabled || !savedMethod || method !== savedMethod}
          onClick={() => onChange('status', { orderStatus: 'on_the_way' })}>Despachar</button>
      </div>
    </form>
  )
}

function OrderCard({ order, onOpen, onChange, action, disabled }) {
  const { orderStatus, paymentStatus } = order
  const canVerify = !['delivered', 'cancelled'].includes(orderStatus) && ['under_review', 'issue'].includes(paymentStatus)
  const [nextStatus, nextLabel] = nextOrderStep[orderStatus] ?? []
  const savedMethod = deliveryLabels.has(order.delivery?.method) ? order.delivery.method : ''
  const whatsappUrl = adminWhatsAppUrl(order)

  return (
    <li className="product-card">
      <h2>{order.publicId}</h2>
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
        <button type="button" onClick={() => onOpen(order)}>
          Abrir último comprobante
        </button>
      )}
      {whatsappUrl && (
        <a className="catalog-button" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
          Contactar por WhatsApp
        </a>
      )}
      {canVerify && <PaymentVerification disabled={disabled} onChange={onChange} />}
      {nextStatus && (
        <button type="button" disabled={disabled || (nextStatus === 'preparing' && paymentStatus !== 'verified')}
          onClick={() => onChange('status', { orderStatus: nextStatus })}>{nextLabel}</button>
      )}
      {orderStatus === 'ready' && <DeliveryActions key={savedMethod} savedMethod={savedMethod} disabled={disabled} onChange={onChange} />}
      {action?.pending && <p role="status">Guardando cambio…</p>}
      {action?.error && <p role="alert">{action.error}</p>}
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
  const current = result?.query === query ? result : null
  const saving = Boolean(action?.pending)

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
    if (orderRequest.current) return
    setPreview(null)
    setAction(null)
    setQuery({ ...query, offset: 0, ...filters })
  }

  async function changeOrder(order, resource, data) {
    if (orderRequest.current || logoutRequest.current) return
    const controller = new AbortController()
    const { signal } = controller
    orderRequest.current = controller
    setAction({ id: order.id, pending: true })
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
      setAction(null)
    } catch (cause) {
      if (signal.aborted) return
      if (cause.status === 401) onSessionEnd(cause.message)
      else setAction({ id: order.id, error: cause.details?.map(({ message }) => message).join(' ') || cause.message })
    } finally {
      orderRequest.current = null
    }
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
            <button type="button" onClick={endSession} disabled={logout?.pending || saving}>Cerrar sesión</button>
            <button type="button" onClick={() => changeFilters({})} disabled={saving}>Actualizar pedidos</button>
            <a href="#/admin/productos">Productos</a>
            <a href="#/admin/publicidad">Publicidad de Inicio</a>
            {logout?.error && <p role="alert">{logout.error}</p>}
          </div>
          {attentionCount > 0 && <AttentionNotice count={attentionCount} onChange={changeFilters} disabled={saving} />}
          <div className="checkout-actions" role="group" aria-label="Vista de pedidos">
            <button type="button" aria-pressed={query.view === 'active'} disabled={saving}
              onClick={() => changeFilters({ view: 'active', orderStatus: '', paymentStatus: '' })}>Activos</button>
            <button type="button" aria-pressed={query.view === 'history'} disabled={saving}
              onClick={() => changeFilters({ view: 'history', orderStatus: '', paymentStatus: '' })}>Historial</button>
          </div>
          <div className="checkout-actions">
            <StatusFilter name="orderStatus" title="Estado del pedido" labels={orderLabels}
              value={query.orderStatus} onChange={changeFilters} disabled={saving} />
            <StatusFilter name="paymentStatus" title="Estado del pago" labels={paymentLabels}
              value={query.paymentStatus} onChange={changeFilters} disabled={saving} />
          </div>
        </>
      )}
      {!current && <p role="status">Consultando pedidos…</p>}
      {current?.error && (
        <div className="checkout-actions">
          <p role="alert">{current.error}</p>
          <button type="button" onClick={() => setQuery({ ...query })}>Reintentar</button>
        </div>
      )}
      {current?.page && (
        <>
          {current.page.orders.length === 0 ? <p role="status">No hay pedidos para esta vista y filtros.</p> : (
            <ul className="product-list">
              {current.page.orders.map((order) => (
                <OrderCard key={order.id} order={order} onOpen={setPreview}
                  onChange={(resource, data) => changeOrder(order, resource, data)}
                  action={action?.id === order.id ? action : null} disabled={saving || logout?.pending} />
              ))}
            </ul>
          )}
          {(query.offset > 0 || current.page.nextOffset !== null) && (
            <nav className="checkout-actions" aria-label="Paginación de pedidos">
              <button type="button" disabled={saving || query.offset === 0}
                onClick={() => changeFilters({ offset: query.offset - query.limit })}>Anterior</button>
              <span>Página {query.offset / query.limit + 1}</span>
              <button type="button" disabled={saving || current.page.nextOffset === null}
                onClick={() => changeFilters({ offset: current.page.nextOffset })}>Siguiente</button>
            </nav>
          )}
        </>
      )}
      {preview && <ReceiptPreview order={preview} onClose={() => setPreview(null)} onSessionEnd={onSessionEnd} />}
    </div>
  )
}

export default function AdminOrders() {
  const [loginNotice, setLoginNotice] = useState(null)
  const endSession = useCallback((notice = loginRequired) => setLoginNotice(notice), [])

  return (
    <main className="catalog">
      <h1>Administración de pedidos</h1>
      {loginNotice ? <AdminLogin notice={loginNotice} onLogin={() => setLoginNotice(null)} />
        : <OrdersPanel onSessionEnd={endSession} />}
    </main>
  )
}
