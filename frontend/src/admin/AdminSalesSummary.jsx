import { useEffect, useState } from 'react'
import { formatPrice } from '../cart.js'
import { fetchAdminAnalyticsSummary } from '../services/admin.js'
import './admin-sales-summary.css'

const numberFormat = new Intl.NumberFormat('es-BO')
const dateFormat = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: 'UTC' })
const dayFormat = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'numeric', timeZone: 'UTC' })
const metrics = [
  { id: 'foodTotalMinor', label: 'Ingresos', format: formatPrice },
  { id: 'orderCount', label: 'Pedidos', format: (value) => numberFormat.format(value) },
  { id: 'quantity', label: 'Unidades', format: (value) => numberFormat.format(value) },
  { id: 'averageTicketMinor', label: 'Ticket promedio', format: formatPrice },
]

function calendarDate(date) {
  return new Date(`${date}T00:00:00Z`)
}

function formatRange({ startDate, endDate }) {
  return dateFormat.formatRange(calendarDate(startDate), calendarDate(endDate))
}

function SummaryMetrics({ current, previous }) {
  return (
    <dl className="admin-sales-metrics">
      {metrics.map(({ id, label, format }) => (
        <div className="admin-surface admin-sales-metric" key={id}>
          <dt>{label}</dt>
          <dd className="admin-sales-metric-value">{format(current[id])}</dd>
          {previous.orderCount > 0 && (
            <dd className="admin-sales-previous-value">Anterior {format(previous[id])}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}

function DailyIncome({ days }) {
  const [selectedDate, setSelectedDate] = useState(days.at(-1).date)
  const selected = days.find(({ date }) => date === selectedDate)
  const max = Math.max(...days.map(({ foodTotalMinor }) => foodTotalMinor))
  const labelInterval = Math.max(1, Math.ceil((days.length - 1) / 5))

  function moveDay(event, index) {
    let next
    switch (event.key) {
      case 'ArrowLeft': next = Math.max(0, index - 1); break
      case 'ArrowRight': next = Math.min(days.length - 1, index + 1); break
      case 'Home': next = 0; break
      case 'End': next = days.length - 1; break
      default: return
    }
    event.preventDefault()
    setSelectedDate(days[next].date)
    event.currentTarget.closest('ol').children[next].querySelector('button').focus()
  }

  return (
    <section className="admin-surface admin-sales-card" aria-labelledby="analytics-daily-income">
      <h3 id="analytics-daily-income">Ingresos por día</h3>
      <p className="admin-sales-day-value" aria-live="polite">
        <time dateTime={selectedDate}>{dateFormat.format(calendarDate(selectedDate))}</time>
        <strong>{formatPrice(selected.foodTotalMinor)}</strong>
      </p>
      <div className="admin-sales-chart">
        <div className="admin-sales-axis" aria-hidden="true">
          <span>{max > 0 && formatPrice(max)}</span>
          <span>{formatPrice(0)}</span>
        </div>
        <div className="admin-sales-chart-scroll">
          <ol className="admin-sales-plot" style={{ '--sales-days': days.length }} aria-label="Ingresos diarios del período">
            {days.map(({ date, foodTotalMinor }, index) => {
              const valueLabel = `${dateFormat.format(calendarDate(date))}, ${formatPrice(foodTotalMinor)}`
              const showLabel = index % labelInterval === 0 || index === days.length - 1
              return (
                <li key={date}>
                  <button type="button" aria-label={valueLabel} title={valueLabel} aria-pressed={date === selectedDate}
                    tabIndex={date === selectedDate ? 0 : -1} onKeyDown={(event) => moveDay(event, index)}
                    onClick={() => setSelectedDate(date)} style={{ '--sales-bar': `${foodTotalMinor / (max || 1) * 100}%` }}>
                    <span aria-hidden="true" />
                  </button>
                  <span className="admin-sales-tick" aria-hidden="true">{showLabel && dayFormat.format(calendarDate(date))}</span>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </section>
  )
}

function UniversityIncome({ universities }) {
  const max = Math.max(1, ...universities.map(({ foodTotalMinor }) => foodTotalMinor))

  return (
    <section className="admin-surface admin-sales-card" aria-labelledby="analytics-universities">
      <h3 id="analytics-universities">Ingresos por universidad</h3>
      <ul className="admin-sales-universities" role="list">
        {universities.map(({ universityId, name, foodTotalMinor }) => (
          <li key={universityId}>
            <div className="admin-sales-row"><span>{name}</span><strong>{formatPrice(foodTotalMinor)}</strong></div>
            <div className="admin-sales-track" aria-hidden="true">
              <span style={{ width: `${foodTotalMinor / max * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function TopProducts({ products }) {
  return (
    <section className="admin-surface admin-sales-card" aria-labelledby="analytics-top-products">
      <h3 id="analytics-top-products">Top 5 de productos por unidades</h3>
      {products.length === 0 ? <p className="admin-analytics-note">No hay unidades vendidas.</p> : (
        <ol className="admin-sales-products">
          {products.map(({ productId, name, quantity }) => (
            <li key={productId}>
              <div className="admin-sales-row">
                <span>{name ?? `Producto (${productId})`}</span>
                <strong>{numberFormat.format(quantity)} {quantity === 1 ? 'unidad' : 'unidades'}</strong>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export default function AdminSalesSummary({ period, onSessionEnd }) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetchAdminAnalyticsSummary(period, signal).then((summary) => {
      if (!signal.aborted) setResult({ summary })
    }).catch((cause) => {
      if (signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setResult({ error: cause.message })
    })
    return () => controller.abort()
  }, [period, attempt, onSessionEnd])

  const summary = result?.summary

  return (
    <section className="admin-sales-summary" aria-labelledby="analytics-summary-title">
      <div>
        <h2 id="analytics-summary-title">Resumen de ventas</h2>
        {summary && <p className="admin-analytics-note">{formatRange(summary.current)} · hora de Bolivia</p>}
      </div>
      {!result && <p className="admin-resource-message" role="status">Consultando resumen de ventas…</p>}
      {result?.error && (
        <div className="admin-resource-message">
          <p role="alert">{result.error}</p>
          <button type="button" onClick={() => { setResult(null); setAttempt(attempt + 1) }}>Reintentar resumen</button>
        </div>
      )}
      {summary && (
        <>
          <SummaryMetrics current={summary.current.totals} previous={summary.previous.totals} />
          <p className="admin-analytics-note">
            {summary.previous.totals.orderCount === 0
              ? 'Sin ventas en el período anterior'
              : `Período anterior · ${formatRange(summary.previous)}`}
          </p>
          {summary.current.totals.orderCount === 0 ? (
            <p className="admin-resource-message" role="status">No hay ventas con pago verificado en este período.</p>
          ) : (
            <>
              <DailyIncome days={summary.daily} />
              <div className="admin-sales-breakdown">
                <UniversityIncome universities={summary.universities} />
                <TopProducts products={summary.topProducts} />
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
