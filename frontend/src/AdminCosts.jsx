import { useCallback, useEffect, useRef, useState } from 'react'
import {
  calculateProductionCosts, maxIngredients, maxMoney, maxPortions, minRatio, parameters, resultFields, validateCostInputs,
} from '../../shared/production-costs.mjs'
import { formatPrice } from './cart.js'
import { downloadCostVersion, fetchCostHistory, fetchCostProducts, fetchCostVersion, fetchOrderCosts, fetchProductCosts,
  saveProductCosts } from './services/admin.js'
import { useAdminRead } from './useAdminRead.js'

const dateFormat = new Intl.DateTimeFormat('es-BO', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'America/La_Paz',
})
const decimalFormat = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const formatDate = (value) => dateFormat.format(new Date(value))
const formatCost = (value) => `Bs ${decimalFormat.format(value)}`
const number = (value) => value === '' ? NaN : Number(value)
const newIngredient = () => ({
  name: '', unit: 'kg', quantity: '1', unitCost: '0', yield: '100', mode: 'calculated', manualCost: '', included: true,
})

function makeDraft(product, inputs) {
  if (!inputs) return {
    name: product.name, code: '', portions: '30', ingredients: [newIngredient()],
    parameters: Object.fromEntries(parameters.map(([key, , fallback, , , unit]) =>
      [key, unit === 'Bs' ? '' : String(unit === '%' ? fallback * 100 : fallback)])),
  }
  return {
    ...inputs,
    portions: String(inputs.portions),
    ingredients: inputs.ingredients.map((item) => ({
      ...item, quantity: String(item.quantity), unitCost: String(item.unitCost), yield: String(item.yield * 100),
      manualCost: item.manualCost === null ? '' : String(item.manualCost),
    })),
    parameters: Object.fromEntries(parameters.map(([key, , , , , unit]) =>
      [key, String(unit === '%' ? inputs.parameters[key] * 100 : inputs.parameters[key])])),
  }
}

function parseDraft(draft) {
  return {
    ...draft,
    portions: number(draft.portions),
    ingredients: draft.ingredients.map((item) => ({
      ...item, quantity: number(item.quantity), unitCost: number(item.unitCost), yield: number(item.yield) / 100,
      manualCost: item.mode === 'manual' ? number(item.manualCost) : null,
    })),
    parameters: Object.fromEntries(parameters.map(([key, , , , , unit]) =>
      [key, number(draft.parameters[key]) / (unit === '%' ? 100 : 1)])),
  }
}

function ReadState({ state, message }) {
  if (state.error) return (
    <div className="checkout-actions">
      <p role="alert">{state.error}</p>
      <button type="button" onClick={state.retry}>Reintentar</button>
    </div>
  )
  return <p role="status">{message}</p>
}

function Pages({ offset, nextOffset, size, onChange }) {
  if (!offset && nextOffset === null) return null
  return (
    <div className="checkout-actions">
      <button type="button" disabled={!offset} onClick={() => onChange(offset - size)}>Anterior</button>
      <span>Página {offset / size + 1}</span>
      <button type="button" disabled={nextOffset === null} onClick={() => onChange(nextOffset)}>Siguiente</button>
    </div>
  )
}

function RecipeInputs({ draft, result, onChange, readOnly, busy }) {
  function changeIngredient(index, patch) {
    onChange({ ...draft, ingredients: draft.ingredients.map((item, position) => position === index ? { ...item, ...patch } : item) })
  }

  return (
    <fieldset className="admin-cost-fields" disabled={readOnly || busy}>
      <div className="admin-cost-grid">
        <label>Nombre de ficha <input required maxLength={120} value={draft.name}
          onChange={(event) => onChange({ ...draft, name: event.target.value })} /></label>
        <label>Código <input required maxLength={40} value={draft.code}
          onChange={(event) => onChange({ ...draft, code: event.target.value })} /></label>
        <label>Porciones <input required type="number" min="1" max={maxPortions} step="1" value={draft.portions}
          onChange={(event) => onChange({ ...draft, portions: event.target.value })} /></label>
      </div>
      <h2>Ingredientes</h2>
      <div className="admin-cost-table" tabIndex={0} role="region" aria-label="Ingredientes">
        <table>
          <thead><tr>
            {['Ingrediente', 'Cantidad', 'Unidad', 'Costo unitario (Bs)', 'Rendimiento (%)',
              'Modo', 'Costo manual (Bs)', 'Incluir', 'Costo de fila', ...(!readOnly ? ['Acción'] : [])].map((title) =>
              <th scope="col" key={title}>{title}</th>)}
          </tr></thead>
          <tbody>
            {draft.ingredients.map((item, index) => (
              <tr key={index}>
                <td><input aria-label={`Ingrediente ${index + 1}`} maxLength={120} required value={item.name}
                  onChange={(event) => changeIngredient(index, { name: event.target.value })} /></td>
                <td><input aria-label={`Cantidad ${index + 1}`} type="number" min="0" max={maxMoney} step="any" required value={item.quantity}
                  onChange={(event) => changeIngredient(index, { quantity: event.target.value })} /></td>
                <td><input aria-label={`Unidad ${index + 1}`} maxLength={24} required value={item.unit}
                  onChange={(event) => changeIngredient(index, { unit: event.target.value })} /></td>
                <td><input aria-label={`Costo unitario ${index + 1}`} type="number" min="0" max={maxMoney} step="any" required value={item.unitCost}
                  onChange={(event) => changeIngredient(index, { unitCost: event.target.value })} /></td>
                <td><input aria-label={`Rendimiento ${index + 1}`} type="number" min={minRatio * 100} max="100" step="any" required value={item.yield}
                  onChange={(event) => changeIngredient(index, { yield: event.target.value })} /></td>
                <td><select aria-label={`Modo de costo ${index + 1}`} value={item.mode}
                  onChange={(event) => changeIngredient(index, { mode: event.target.value })}>
                  <option value="calculated">Calculado</option><option value="manual">Manual</option>
                </select></td>
                <td><input aria-label={`Costo manual ${index + 1}`} type="number" min="0" max={maxMoney} step="any"
                  required={item.mode === 'manual'} disabled={item.mode !== 'manual'} value={item.mode === 'manual' ? item.manualCost : ''}
                  onChange={(event) => changeIngredient(index, { manualCost: event.target.value })} /></td>
                <td><input aria-label={`Incluir ingrediente ${index + 1} en materia prima`} type="checkbox" checked={item.included}
                  onChange={(event) => changeIngredient(index, { included: event.target.checked })} /></td>
                <td>{result ? formatCost(result.ingredientCosts[index]) : '—'}</td>
                {!readOnly && <td><button type="button" disabled={draft.ingredients.length === 1} aria-label={`Quitar ingrediente ${index + 1}`}
                  onClick={() => onChange({ ...draft, ingredients: draft.ingredients.filter((_, position) => position !== index) })}>Quitar</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && <button type="button" disabled={draft.ingredients.length >= maxIngredients}
        onClick={() => onChange({ ...draft, ingredients: [...draft.ingredients, newIngredient()] })}>Agregar ingrediente</button>}
      <h2>Parámetros y precios del ejercicio</h2>
      <div className="admin-cost-grid">
        {parameters.map(([key, label, , min, max, unit]) => {
          const scale = unit === '%' ? 100 : 1
          return (
            <label key={key}>{label}{unit && ` (${unit})`}
              <input required type="number" min={min * scale} max={max * scale} step="any" value={draft.parameters[key]}
                onChange={(event) => onChange({ ...draft, parameters: { ...draft.parameters, [key]: event.target.value } })} />
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function Results({ result }) {
  return (
    <section className="checkout-notice admin-cost-results">
      <h2>Resultados de la ficha</h2>
      {result ? (
        <dl className="admin-cost-grid">
          {resultFields.map(([field, label]) => <div key={field}>
            <dt>{label}</dt>
            <dd>{field === 'realRawMaterialPercent' ? `${decimalFormat.format(result[field])} %` : formatCost(result[field])}</dd>
          </div>)}
        </dl>
      ) : <p>Completa las entradas válidas para calcular los resultados.</p>}
    </section>
  )
}

function History({ id, onSessionEnd, currentId, selectedId, onSelect }) {
  const [offset, setOffset] = useState(0)
  const load = useCallback((signal) => fetchCostHistory(id, offset, signal), [id, offset])
  const state = useAdminRead(load, onSessionEnd)

  return (
    <section className="admin-cost-history">
      <h2>Historial de versiones</h2>
      {!state.data ? <ReadState state={state} message="Cargando historial…" /> : (
        <>
          <ul>
            {state.data.versions.map((version) => (
              <li key={version.id}>
                {formatDate(version.createdAt)} (Bolivia) · {version.adminUsername} · Fórmula {version.formulaVersion}
                {version.id === currentId ? ' · Vigente' : (
                  <button type="button" disabled={version.id === selectedId} onClick={() => onSelect(version.id)}>Ver versión</button>
                )}
              </li>
            ))}
          </ul>
          <Pages offset={offset} nextOffset={state.data.nextOffset} size={20} onChange={setOffset} />
        </>
      )}
    </section>
  )
}

function HistoricalVersion({ product, versionId, onSessionEnd, onDownload, busy }) {
  const load = useCallback((signal) => fetchCostVersion(product.id, versionId, signal), [product.id, versionId])
  const state = useAdminRead(load, onSessionEnd)
  if (!state.data) return <ReadState state={state} message="Cargando versión…" />

  const { version } = state.data
  return (
    <>
      <p>Versión histórica de {formatDate(version.createdAt)} (Bolivia) · {version.adminUsername}</p>
      <RecipeInputs draft={makeDraft(product, version.inputs)} result={version.results} readOnly />
      <Results result={version.results} />
      <div className="checkout-actions">
        <button type="button" disabled={busy} onClick={() => onDownload(version.id)}>Descargar Excel</button>
      </div>
    </>
  )
}

function CostEditor({ product, initialVersion, onSessionEnd, onSaved, onReload }) {
  const [version, setVersion] = useState(initialVersion)
  const [draft, setDraft] = useState(() => makeDraft(product, initialVersion?.inputs))
  const [historyId, setHistoryId] = useState(null)
  const [action, setAction] = useState(null)
  const request = useRef(null)
  const inputs = parseDraft(draft)
  const errors = validateCostInputs(inputs)
  const result = errors.length === 0 ? calculateProductionCosts(inputs) : null
  const busy = action?.pending

  useEffect(() => () => request.current?.abort(), [])

  async function run(work) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setAction({ pending: true })
    try {
      await work(controller.signal)
      if (!controller.signal.aborted) setAction(null)
    } catch (error) {
      if (controller.signal.aborted) return
      if (error.status === 401) onSessionEnd()
      else setAction({ error: error.message, conflict: error.status === 409 })
    } finally {
      request.current = null
    }
  }

  function save(event) {
    event.preventDefault()
    if (errors.length) {
      setAction({ error: errors[0].message })
      return
    }
    run(async (signal) => {
      const saved = await saveProductCosts(product.id, version?.id ?? null, inputs, signal)
      if (signal.aborted) return
      setVersion(saved.version)
      setDraft(makeDraft(saved.product, saved.version.inputs))
      onSaved(saved.product)
    })
  }

  function download(versionId) {
    run(async (signal) => {
      const blob = await downloadCostVersion(product.id, versionId, signal)
      if (signal.aborted) return
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `costos-${versionId}.xlsx`
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  return (
    <div className="admin-cost-editor">
      <p>Precio público del catálogo <strong>{formatPrice(product.priceMinor)}</strong></p>
      {version?.sourceSheet && <p>Hoja de origen <strong>{version.sourceSheet}</strong></p>}
      {historyId ? (
        <>
          <div className="checkout-actions"><button type="button" onClick={() => setHistoryId(null)}>Volver a la ficha vigente</button></div>
          <HistoricalVersion product={product} versionId={historyId} onSessionEnd={onSessionEnd} onDownload={download} busy={busy} />
        </>
      ) : (
        <form className="checkout-form" onSubmit={save}>
          <RecipeInputs draft={draft} result={result} onChange={setDraft} busy={busy} />
          <Results result={result} />
          <div className="checkout-actions">
            <button type="submit" disabled={busy}>{busy ? 'Procesando…' : 'Guardar'}</button>
            {version && <button type="button" disabled={busy} onClick={() => download(version.id)}>Descargar Excel guardado</button>}
          </div>
          {version && <p role="status">Versión guardada el {formatDate(version.createdAt)} (Bolivia) por {version.adminUsername}.</p>}
        </form>
      )}
      {action?.error && <p role="alert">{action.error}</p>}
      {action?.conflict && <button type="button" onClick={onReload}>Cargar ficha vigente</button>}
      {version && <History key={version.id} id={product.id} onSessionEnd={onSessionEnd} currentId={version.id}
        selectedId={historyId} onSelect={setHistoryId} />}
    </div>
  )
}

function ProductCost({ id, onSessionEnd, onSaved }) {
  const load = useCallback((signal) => fetchProductCosts(id, signal), [id])
  const state = useAdminRead(load, onSessionEnd)
  if (!state.data) return <ReadState state={state} message="Cargando ficha…" />
  return <CostEditor product={state.data.product} initialVersion={state.data.version} onSessionEnd={onSessionEnd}
    onSaved={onSaved} onReload={state.retry} />
}

export function ProductionCosts({ onSessionEnd }) {
  const [offset, setOffset] = useState(0)
  const [productId, setProductId] = useState('')
  const [updated, setUpdated] = useState({})
  const load = useCallback((signal) => fetchCostProducts(offset, signal), [offset])
  const state = useAdminRead(load, onSessionEnd)
  if (!state.data) return <ReadState state={state} message="Cargando productos…" />

  return (
    <div className="admin-costs">
      <div className="checkout-field">
        <label htmlFor="cost-product">Producto</label>
        <select id="cost-product" value={productId} onChange={(event) => setProductId(event.target.value)}>
          <option value="">Selecciona un producto</option>
          {state.data.products.map((row) => <option key={row.id} value={row.id}>
            {row.name} · {row.currentCostVersionId || updated[row.id] ? 'Con ficha' : 'Sin ficha'}
          </option>)}
        </select>
        {productId && <small>ID del producto {productId}</small>}
        {state.data.products.length === 0 && <p>No hay productos en esta página.</p>}
      </div>
      <Pages offset={offset} nextOffset={state.data.nextOffset} size={50} onChange={(next) => {
        setOffset(next)
        setProductId('')
      }} />
      {productId && <ProductCost key={productId} id={productId} onSessionEnd={onSessionEnd}
        onSaved={(product) => setUpdated((previous) => ({ ...previous, [product.id]: true }))} />}
    </div>
  )
}

export function OrderCosts({ id, onSessionEnd }) {
  const load = useCallback((signal) => fetchOrderCosts(id, signal), [id])
  const state = useAdminRead(load, onSessionEnd)
  if (!state.data) return <ReadState state={state} message="Cargando costos del pedido…" />

  const { items, coverage, subtotal } = state.data
  return (
    <section className="checkout-notice">
      <h3>Estimación de producción al registrar el pedido</h3>
      {coverage === 'none' ? <p>Pedido sin estimación histórica.</p> : (
        <>
          {coverage === 'partial' && <p>Estimación incompleta. Hay productos sin ficha al registrar el pedido.</p>}
          <ul>
            {items.map(({ productId, name, quantity, estimate }) => (
              <li key={productId}>{quantity} × {name} · {estimate
                ? `Variable ${formatCost(estimate.variableLine)} · Total ${formatCost(estimate.totalLine)} · Ficha del ${formatDate(estimate.versionDate)}`
                : 'Sin estimación'}</li>
            ))}
          </ul>
          <p><strong>{coverage === 'partial' ? 'Subtotal parcial' : 'Estimación completa'}</strong>
            {' · '}Variable {formatCost(subtotal.variable)} · Total {formatCost(subtotal.total)}</p>
        </>
      )}
    </section>
  )
}
