import { useEffect, useState } from 'react'
import { isOutsideServiceHours, validateCheckout } from './checkout.js'
import { fetchUniversities } from './services/universities.js'

function Checkout({ cart, draft, onDraftChange, preparedOrder, onValidated }) {
  const [catalog, setCatalog] = useState({ universities: [], loading: true, error: '' })
  const [attempt, setAttempt] = useState(0)
  const [errors, setErrors] = useState({})
  const [now, setNow] = useState(Date.now)
  const { universities, loading, error } = catalog

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal

    async function loadUniversities() {
      try {
        const universities = await fetchUniversities(signal)
        if (!signal.aborted) setCatalog({ universities, loading: false, error: '' })
      } catch (cause) {
        if (!signal.aborted) setCatalog({ universities: [], loading: false, error: cause.message })
      }
    }

    loadUniversities()
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  function retry() {
    setCatalog({ universities: [], loading: true, error: '' })
    setAttempt((current) => current + 1)
  }

  function updateField(event) {
    const { name, value } = event.target
    onDraftChange(name, value)
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  function fieldProps(name, hintId) {
    return {
      id: name,
      name,
      value: draft[name],
      onChange: updateField,
      'aria-invalid': errors[name] ? true : undefined,
      'aria-describedby': [hintId, errors[name] && `${name}-error`].filter(Boolean).join(' ') || undefined,
    }
  }

  function fieldError(name) {
    return errors[name] && <small id={`${name}-error`} role="alert">{errors[name]}</small>
  }

  function submit(event) {
    event.preventDefault()
    const { errors, order } = validateCheckout(draft, universities, cart)
    setErrors(errors)
    onValidated(order)
  }

  const noUniversities = !loading && universities.length === 0
  const isPrepared = preparedOrder
    && Date.parse(preparedOrder.requestedFor) > now
    && universities.some(({ universityId }) => universityId === preparedOrder.universityId)

  return (
    <>
      <h1>Datos de entrega</h1>
      {isOutsideServiceHours(now) && (
        <p className="checkout-notice" role="status">Estamos cerrados. Puedes programar tu pedido para un horario de atención.</p>
      )}
      <form className="checkout-form" noValidate onSubmit={submit}>
        <div className="checkout-field">
          <label htmlFor="name">Nombre</label>
          <input {...fieldProps('name')} autoComplete="name" maxLength={100} required />
          {fieldError('name')}
        </div>
        <div className="checkout-field">
          <label htmlFor="phone">Teléfono</label>
          <input {...fieldProps('phone')} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={8} required />
          {fieldError('phone')}
        </div>
        <div className="checkout-field">
          <label htmlFor="universityId">Universidad</label>
          <select {...fieldProps('universityId')} disabled={universities.length === 0} required>
            <option value="">Elige una universidad</option>
            {universities.map(({ universityId, name }) => (
              <option key={universityId} value={universityId}>{name}</option>
            ))}
          </select>
          {fieldError('universityId')}
        </div>
        {loading && <p role="status">Cargando universidades…</p>}
        {noUniversities && (
          <div className="checkout-actions">
            {error
              ? <p role="alert">{error}</p>
              : <p role="status">No hay universidades disponibles por el momento.</p>}
            <button type="button" onClick={retry}>Reintentar</button>
          </div>
        )}
        <div className="checkout-field">
          <label htmlFor="deliveryReference">Referencia de entrega</label>
          <input {...fieldProps('deliveryReference')} maxLength={200} required />
          {fieldError('deliveryReference')}
        </div>
        <div className="checkout-field">
          <label htmlFor="notes">Notas (opcional)</label>
          <textarea {...fieldProps('notes')} rows={3} maxLength={500} />
          {fieldError('notes')}
        </div>
        <div className="checkout-field">
          <label htmlFor="requestedFor">Fecha y hora solicitadas</label>
          <input {...fieldProps('requestedFor', 'schedule-help')} type="datetime-local" required />
          <small id="schedule-help">Horario de Bolivia. Desde las 11:00 hasta antes de las 22:00.</small>
          {fieldError('requestedFor')}
        </div>
        {errors.items && <p role="alert">{errors.items}</p>}
        <div className="checkout-actions">
          <a href="#/carrito">Volver al carrito</a>
          <button type="submit" disabled={universities.length === 0}>Validar datos</button>
        </div>
        {isPrepared && <p role="status">Datos validados para revisar tu pedido.</p>}
      </form>
    </>
  )
}

export default Checkout
