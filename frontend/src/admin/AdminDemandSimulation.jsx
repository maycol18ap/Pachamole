import { useEffect, useRef, useState } from 'react'
import { demandSeries, drawDemandChart } from './demand-chart.js'
import simulationUrl from './demand-simulation.json?url'
import './admin-demand-simulation.css'

const universities = ['UDI', 'Univalle', 'UCEBOL']
const metricsFormat = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 4, maximumFractionDigits: 4 })
const countFormat = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 2 })
const loadError = 'No pudimos cargar la simulación de demanda.'

function DemandChart({ rows, maximum, university, timeZone }) {
  const canvas = useRef(null)
  const [selected, setSelected] = useState(0)
  const { dateTime } = rows[selected]
  const clock = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone, hourCycle: 'h23' })
  const selectedLabel = clock.format(new Date(dateTime))

  useEffect(() => {
    const target = canvas.current
    const formatDay = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'numeric', timeZone })
    const draw = () => drawDemandChart(target, rows, maximum, selected, formatDay)
    const observer = new ResizeObserver(draw)
    observer.observe(target)
    draw()
    return () => observer.disconnect()
  }, [rows, maximum, selected, timeZone])

  return (
    <figure className="admin-surface admin-demand-card admin-demand-chart">
      <figcaption><h3>Pedidos por hora en {university}</h3></figcaption>
      <ul className="admin-demand-legend" aria-label="Leyenda del gráfico" role="list">
        {demandSeries.map(({ key, label, color, line }) => (
          <li key={key}><span aria-hidden="true" style={{ borderTopColor: color, borderTopStyle: line }} />{label}</li>
        ))}
      </ul>
      <canvas ref={canvas} role="img" aria-label={`Series horarias observada, baseline y Ridge de ${university}`} />
      <div className="admin-field admin-demand-hour">
        <label htmlFor="admin-demand-hour">Hora consultada</label>
        <input id="admin-demand-hour" type="range" min={0} max={rows.length - 1} step={1}
          value={selected} aria-valuetext={selectedLabel} onChange={(event) => setSelected(Number(event.target.value))} />
      </div>
      <div className="admin-demand-reading" aria-live="polite">
        <time dateTime={dateTime}>{selectedLabel}</time>
        <dl>
          {demandSeries.map(({ key, label }) => (
            <div key={key}><dt>{label}</dt><dd>{countFormat.format(rows[selected][key])}</dd></div>
          ))}
        </dl>
      </div>
    </figure>
  )
}

function DemandMetrics({ university, metrics }) {
  return (
    <section className="admin-surface admin-demand-card" aria-labelledby="admin-demand-metrics-title">
      <h3 id="admin-demand-metrics-title">Errores de predicción en {university}</h3>
      <p className="admin-analytics-note">{metrics.sampleCount} horas evaluadas. MAE y RMSE en pedidos.</p>
      <table className="admin-analytics-table admin-demand-metrics">
        <thead><tr><th scope="col">Modelo</th><th scope="col">MAE</th><th scope="col">RMSE</th></tr></thead>
        <tbody>
          <tr><th scope="row">Baseline</th><td>{metricsFormat.format(metrics.baseline.mae)}</td><td>{metricsFormat.format(metrics.baseline.rmse)}</td></tr>
          <tr><th scope="row">Ridge</th><td>{metricsFormat.format(metrics.ridge.mae)}</td><td>{metricsFormat.format(metrics.ridge.rmse)}</td></tr>
        </tbody>
      </table>
    </section>
  )
}

export default function AdminDemandSimulation() {
  const [university, setUniversity] = useState('UDI')
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const response = await fetch(simulationUrl, { signal })
        if (!response.ok) throw new Error(loadError)
        const report = await response.json()
        if (report?.dataType !== 'sintetico' || !Array.isArray(report.rows) || !report.testPeriod || !report.metrics?.byUniversity) {
          throw new Error(loadError)
        }
        if (!signal.aborted) setResult({ report })
      } catch {
        if (!signal.aborted) setResult({ error: true })
      }
    }
    load()
    return () => controller.abort()
  }, [attempt])

  const report = result?.report
  const rows = report?.rows.filter((row) => row.university === university)
  const metrics = report?.metrics.byUniversity[university]
  const maximum = report && Math.max(0, ...report.rows.map((row) => Math.max(row.observed, row.baseline, row.ridge)))

  return (
    <section className="admin-demand" aria-labelledby="admin-demand-title">
      <div className="admin-demand-intro">
        <h2 id="admin-demand-title">Simulación con datos sintéticos</h2>
        <p>Ridge estima los pedidos una hora adelante usando el conteo observado de la hora anterior en la misma universidad. El baseline usa ese conteo como predicción.</p>
        {report && <p className="admin-analytics-note">Período evaluado · {new Intl.DateTimeFormat('es-BO', {
          dateStyle: 'medium', timeStyle: 'short', timeZone: report.timeZone, hourCycle: 'h23',
        }).formatRange(new Date(report.testPeriod.startAt), new Date(report.testPeriod.endAt))} · hora de Bolivia</p>}
      </div>
      {!result && <p className="admin-resource-message" role="status">Cargando simulación de demanda…</p>}
      {result?.error && (
        <div className="admin-resource-message">
          <p role="alert">{loadError}</p>
          <button type="button" onClick={() => { setResult(null); setAttempt(attempt + 1) }}>Reintentar simulación</button>
        </div>
      )}
      {report && (
        <>
          <div className="admin-field admin-demand-university">
            <label htmlFor="admin-demand-university">Universidad</label>
            <select id="admin-demand-university" value={university} onChange={(event) => setUniversity(event.target.value)}>
              {universities.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          {rows.length > 0 && metrics ? (
            <>
              <DemandChart key={university} rows={rows} maximum={maximum} university={university} timeZone={report.timeZone} />
              <DemandMetrics university={university} metrics={metrics} />
            </>
          ) : <p className="admin-resource-message" role="status">No hay resultados para {university}.</p>}
        </>
      )}
    </section>
  )
}
