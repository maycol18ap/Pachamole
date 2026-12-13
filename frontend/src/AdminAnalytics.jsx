import { useCallback, useEffect, useRef, useState } from 'react'
import AdminConsole from './admin/AdminConsole.jsx'
import AdminDemandSimulation from './admin/AdminDemandSimulation.jsx'
import AdminLogin from './admin/AdminLogin.jsx'
import AdminSalesSummary from './admin/AdminSalesSummary.jsx'
import { universityLabels } from './admin-orders/order-display.js'
import { formatPrice } from './cart.js'
import { fetchAdminAnalytics, fetchAdminProductCatalog, logoutAdmin } from './services/admin.js'
import './admin/admin-analytics.css'

const pageSize = 20
const expiredNotice = 'La sesión venció. Inicia sesión para consultar las estadísticas.'
const views = [
  { id: 'sales', tab: 'Ventas' },
  { id: 'demand', tab: 'Simulación de demanda' },
]
const groups = [
  { id: 'university', tab: 'Por universidad', entity: 'Universidad', idKey: 'universityId', count: 'Pedidos', countKey: 'orderCount' },
  { id: 'product', tab: 'Por producto', entity: 'Producto', idKey: 'productId', count: 'Unidades', countKey: 'quantity' },
]

function AnalyticsTabs({ tabs, label, prefix, selected, onSelect }) {
  const [focused, setFocused] = useState(selected)

  function moveFocus(event, index) {
    let next
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break
      case 'Home': next = 0; break
      case 'End': next = tabs.length - 1; break
      default: return
    }
    event.preventDefault()
    event.currentTarget.parentElement.children[next].focus()
  }

  return (
    <div role="tablist" aria-label={label} className="admin-analytics-tabs" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(selected)
    }}>
      {tabs.map(({ id, tab }, index) => (
        <button key={id} type="button" role="tab" id={`${prefix}-tab-${id}`} aria-controls={`${prefix}-panel-${id}`}
          aria-selected={selected === id} tabIndex={focused === id ? 0 : -1}
          onFocus={() => setFocused(id)} onKeyDown={(event) => moveFocus(event, index)} onClick={() => {
            setFocused(id)
            onSelect(id)
          }}>
          {tab}
        </button>
      ))}
    </div>
  )
}

function SalesTable({ group, rows, productNames }) {
  return (
    <div className="admin-surface admin-analytics-results">
      <table className="admin-analytics-table">
        <thead>
          <tr>
            <th scope="col">{group.entity}</th>
            <th scope="col">{group.count}</th>
            <th scope="col">Ingresos</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const id = row[group.idKey]
            const name = group.id === 'product'
              ? productNames.get(id) || `Producto (${id})`
              : universityLabels[id] ?? id
            return (
              <tr key={id}>
                <th scope="row">{name}</th>
                <td>{row[group.countKey]}</td>
                <td>{formatPrice(row.foodTotalMinor)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function AnalyticsReport({ group, onSessionEnd }) {
  const [query, setQuery] = useState({ offsets: [0] })
  const [result, setResult] = useState(null)
  const [productNames, setProductNames] = useState(null)
  const { offsets } = query
  const current = result?.query === query ? result : null
  const page = current?.page
  const nextOffset = page?.nextOffset ?? null
  const waitingForNames = group.id === 'product' && page?.rows.length > 0 && productNames === null
  const loading = !current || waitingForNames

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetchAdminAnalytics({ groupBy: group.id, limit: pageSize, offset: query.offsets.at(-1) }, signal)
      .then((page) => {
        if (!signal.aborted) setResult({ query, page })
      }).catch((cause) => {
        if (signal.aborted) return
        if (cause.status === 401) onSessionEnd()
        else setResult({ query, error: cause.message })
      })
    return () => controller.abort()
  }, [group.id, query, onSessionEnd])

  useEffect(() => {
    if (group.id !== 'product') return
    const controller = new AbortController()
    const { signal } = controller
    fetchAdminProductCatalog(signal).then((products) => {
      if (!signal.aborted) setProductNames(new Map(products.map(({ productId, name }) => [productId, name])))
    }).catch((cause) => {
      if (signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setProductNames(new Map())
    })
    return () => controller.abort()
  }, [group.id, onSessionEnd])

  return (
    <>
      {loading && <p className="admin-resource-message" role="status">Consultando estadísticas…</p>}
      {current?.error && (
        <div className="admin-resource-message">
          <p role="alert">{current.error}</p>
          <button type="button" onClick={() => setQuery({ offsets })}>Reintentar</button>
        </div>
      )}
      {page && !loading && (page.rows.length ? (
        <SalesTable group={group} rows={page.rows} productNames={productNames} />
      ) : <p className="admin-resource-message" role="status">No hay ventas con pago verificado en esta página.</p>)}
      {(offsets.length > 1 || nextOffset !== null || (!current && result?.page)) && (
        <nav className="admin-pagination" aria-label="Paginación de estadísticas">
          <button type="button" disabled={offsets.length === 1}
            onClick={() => setQuery({ offsets: offsets.slice(0, -1) })}>Anterior</button>
          <span aria-live="polite">Página {offsets.length}</span>
          <button type="button" disabled={loading || nextOffset === null}
            onClick={() => setQuery({ offsets: [...offsets, nextOffset] })}>Siguiente</button>
        </nav>
      )}
    </>
  )
}

function AnalyticsPanel({ selected, onSelect, onSessionEnd }) {
  const [logout, setLogout] = useState(null)
  const [period, setPeriod] = useState('7d')
  const [view, setView] = useState('sales')
  const logoutRequest = useRef(null)
  useEffect(() => () => logoutRequest.current?.abort(), [])

  async function endSession() {
    if (logoutRequest.current) return
    const controller = new AbortController()
    logoutRequest.current = controller
    setLogout({ pending: true })
    try {
      await logoutAdmin(controller.signal)
      if (!controller.signal.aborted) onSessionEnd('Sesión cerrada. Inicia sesión para consultar las estadísticas.')
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setLogout({ error: cause.message })
    } finally {
      logoutRequest.current = null
    }
  }

  return (
    <AdminConsole section="analytics" logout={logout} onLogout={endSession}
      filters={(
        <>
          <div className="admin-analytics-view-tabs">
            <AnalyticsTabs tabs={views} label="Vistas de estadísticas" prefix="analytics-view" selected={view} onSelect={setView} />
          </div>
          {view === 'sales' && (
            <div className="admin-field admin-analytics-period">
              <label htmlFor="analytics-period">Período del resumen</label>
              <select id="analytics-period" value={period} onChange={(event) => setPeriod(event.target.value)}>
                <option value="today">Hoy</option>
                <option value="7d">Últimos 7 días</option>
                <option value="30d">Últimos 30 días</option>
              </select>
            </div>
          )}
        </>
      )}>
      <div className="admin-analytics-panel" role="tabpanel" id="analytics-view-panel-sales"
        aria-labelledby="analytics-view-tab-sales" tabIndex={0} hidden={view !== 'sales'}>
        <AdminSalesSummary key={period} period={period} onSessionEnd={onSessionEnd} />
        <section className="admin-analytics-tables" aria-labelledby="analytics-history-title">
          <div>
            <h2 id="analytics-history-title">Historial de ventas verificadas</h2>
            <p className="admin-analytics-note">Incluye todos los períodos.</p>
          </div>
          <AnalyticsTabs tabs={groups} label="Agrupar ventas" prefix="analytics" selected={selected} onSelect={onSelect} />
          {groups.map((group) => (
            <div key={group.id} role="tabpanel" id={`analytics-panel-${group.id}`} aria-labelledby={`analytics-tab-${group.id}`}
              className="admin-analytics-panel" tabIndex={0} hidden={selected !== group.id}>
              {selected === group.id && <AnalyticsReport group={group} onSessionEnd={onSessionEnd} />}
            </div>
          ))}
        </section>
      </div>
      <div className="admin-analytics-panel" role="tabpanel" id="analytics-view-panel-demand"
        aria-labelledby="analytics-view-tab-demand" tabIndex={0} hidden={view !== 'demand'}>
        {view === 'demand' && <AdminDemandSimulation />}
      </div>
    </AdminConsole>
  )
}

export default function AdminAnalytics() {
  const [selected, setSelected] = useState('university')
  const [loginNotice, setLoginNotice] = useState(null)
  const onSessionEnd = useCallback((notice = expiredNotice) => setLoginNotice(notice), [])

  if (loginNotice) return <AdminLogin title="Estadísticas" notice={loginNotice} onLogin={() => setLoginNotice(null)} />

  return <AnalyticsPanel selected={selected} onSelect={setSelected} onSessionEnd={onSessionEnd} />
}
