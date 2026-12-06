import { useCallback, useEffect, useRef, useState } from 'react'
import { OrderCosts, ProductionCosts } from './AdminCosts.jsx'
import { formatPrice } from './cart.js'
import { orderLabels, paymentLabels } from './order-status.js'
import { fetchAdminOrders, fetchAdminReceipt, loginAdmin, logoutAdmin } from './services/admin.js'

const initialQuery = { view: 'active', orderStatus: '', paymentStatus: '', limit: 20, offset: 0 }
const loginRequired = 'Inicia sesión para acceder a la administración.'
const deliveryTime = new Intl.DateTimeFormat('es-BO', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz',
})

function AdminLogin({ notice, onLogin }) {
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

function StatusFilter({ name, title, labels, value, onChange }) {
  return (
    <div className="checkout-field">
      <label htmlFor={name}>{title}</label>
      <select id={name} value={value} onChange={(event) => onChange({ [name]: event.target.value })}>
        <option value="">Todos</option>
        {[...labels].map(([status, label]) => <option key={status} value={status}>{label}</option>)}
      </select>
    </div>
  )
}

function AttentionNotice({ count, onChange }) {
  return (
    <aside className="checkout-notice">
      <p role="status">{count === 1 ? '1 pedido requiere atención' : `${count} pedidos requieren atención`}</p>
      <div className="checkout-actions">
        <button type="button" onClick={() => onChange({ view: 'history', orderStatus: '', paymentStatus: 'refund_pending' })}>
          Reembolsos en historial
        </button>
        <button type="button" onClick={() => onChange({ view: 'active', orderStatus: '', paymentStatus: 'issue' })}>
          Incidencias en activos
        </button>
        <button type="button" onClick={() => onChange({ view: 'history', orderStatus: '', paymentStatus: 'issue' })}>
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

function OrderCard({ order, onOpen, onSessionEnd }) {
  const [showCosts, setShowCosts] = useState(false)
  return (
    <li className="product-card">
      <h2>{order.publicId}</h2>
      <dl>
        <dt>Estado del pedido</dt>
        <dd>{orderLabels.get(order.orderStatus)}</dd>
        <dt>Estado del pago</dt>
        <dd>{paymentLabels.get(order.paymentStatus) ?? 'Sin registro de pago'}</dd>
        <dt>Entrega (hora de Bolivia)</dt>
        <dd><time dateTime={order.requestedFor}>{deliveryTime.format(new Date(order.requestedFor))}</time></dd>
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
      <button type="button" aria-expanded={showCosts} onClick={() => setShowCosts(!showCosts)}>
        {showCosts ? 'Ocultar costos estimados' : 'Consultar costos estimados'}
      </button>
      {showCosts && <OrderCosts id={order.id} onSessionEnd={onSessionEnd} />}
      {order.receipts.length > 0 && (
        <button type="button" onClick={() => onOpen(order)}>
          Abrir último comprobante
        </button>
      )}
    </li>
  )
}

function OrdersPanel({ onSessionEnd }) {
  const [query, setQuery] = useState(initialQuery)
  const [result, setResult] = useState(null)
  const [attentionCount, setAttentionCount] = useState(null)
  const [preview, setPreview] = useState(null)
  const current = result?.query === query ? result : null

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

  function changeFilters(filters) {
    setPreview(null)
    setQuery({ ...query, offset: 0, ...filters })
  }

  return (
    <div className="admin-orders">
      {attentionCount !== null && (
        <>
          {attentionCount > 0 && <AttentionNotice count={attentionCount} onChange={changeFilters} />}
          <div className="checkout-actions" role="group" aria-label="Vista de pedidos">
            <button type="button" aria-pressed={query.view === 'active'}
              onClick={() => changeFilters({ view: 'active', orderStatus: '', paymentStatus: '' })}>Activos</button>
            <button type="button" aria-pressed={query.view === 'history'}
              onClick={() => changeFilters({ view: 'history', orderStatus: '', paymentStatus: '' })}>Historial</button>
          </div>
          <div className="checkout-actions">
            <StatusFilter name="orderStatus" title="Estado del pedido" labels={orderLabels}
              value={query.orderStatus} onChange={changeFilters} />
            <StatusFilter name="paymentStatus" title="Estado del pago" labels={paymentLabels}
              value={query.paymentStatus} onChange={changeFilters} />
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
              {current.page.orders.map((order) => <OrderCard key={order.id} order={order} onOpen={setPreview} onSessionEnd={onSessionEnd} />)}
            </ul>
          )}
          {(query.offset > 0 || current.page.nextOffset !== null) && (
            <nav className="checkout-actions" aria-label="Paginación de pedidos">
              <button type="button" disabled={query.offset === 0}
                onClick={() => setQuery({ ...query, offset: query.offset - query.limit })}>Anterior</button>
              <span>Página {query.offset / query.limit + 1}</span>
              <button type="button" disabled={current.page.nextOffset === null}
                onClick={() => setQuery({ ...query, offset: current.page.nextOffset })}>Siguiente</button>
            </nav>
          )}
        </>
      )}
      {preview && <ReceiptPreview order={preview} onClose={() => setPreview(null)} onSessionEnd={onSessionEnd} />}
    </div>
  )
}

function AdminPanel({ costs, onSessionEnd }) {
  const [logout, setLogout] = useState(null)
  const logoutRequest = useRef(null)
  useEffect(() => () => logoutRequest.current?.abort(), [])

  async function endSession() {
    if (logoutRequest.current) return
    const controller = new AbortController()
    logoutRequest.current = controller
    setLogout({ pending: true })
    try {
      await logoutAdmin(controller.signal)
      if (!controller.signal.aborted) onSessionEnd('Sesión cerrada. Inicia sesión para acceder a la administración.')
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setLogout({ error: cause.message })
    } finally {
      logoutRequest.current = null
    }
  }

  return (
    <>
      <nav className="catalog-nav admin-nav" aria-label="Administración">
        <a href="#/admin/pedidos" aria-current={costs ? undefined : 'page'}>Pedidos</a>
        <a href="#/admin/costos" aria-current={costs ? 'page' : undefined}>Costos de producción</a>
        <button type="button" onClick={endSession} disabled={logout?.pending}>Cerrar sesión</button>
      </nav>
      {logout?.error && <p role="alert">{logout.error}</p>}
      <h1>{costs ? 'Costos de producción' : 'Administración de pedidos'}</h1>
      {costs ? <ProductionCosts onSessionEnd={onSessionEnd} /> : <OrdersPanel onSessionEnd={onSessionEnd} />}
    </>
  )
}

export default function AdminOrders({ costs }) {
  const [loginNotice, setLoginNotice] = useState(null)
  const endSession = useCallback((notice = loginRequired) => setLoginNotice(notice), [])
  return (
    <main className="catalog">
      {loginNotice ? (
        <>
          <h1>Administración</h1>
          <AdminLogin notice={loginNotice} onLogin={() => setLoginNotice(null)} />
        </>
      ) : <AdminPanel costs={costs} onSessionEnd={endSession} />}
    </main>
  )
}
