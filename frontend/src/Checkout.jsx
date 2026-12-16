import { useEffect, useRef, useState } from 'react'
import customerIcon from './assets/checkout/usuario_formulario-04_5feb4b86.svg'
import paymentIcon from './assets/checkout/forma_de_pago-03_5ad38980.svg'
import { formatPrice, summarizeCart } from './cart.js'
import { boliviaDate, closedDayMessage, isDeliveryDate, unavailableSlotMessage, validateCheckout } from './checkout.js'
import { CART_HASH, MENU_HASH } from './public-navigation.js'
import { fetchSlots } from './services/slots.js'
import { fetchUniversities } from './services/universities.js'
import './public-checkout.css'

function CheckoutSummary({ products, cart }) {
  const { lines, subtotalMinor } = summarizeCart(products, cart)

  return (
    <section className="public-checkout-summary" aria-labelledby="checkout-summary-title">
      <h2 id="checkout-summary-title">Resumen de tu pedido</h2>
      <ul>
        {lines.map(({ product, quantity, subtotalMinor: lineSubtotalMinor }) => (
          <li key={product.productId}>
            <span>{quantity} × {product.name}</span>
            <span>{formatPrice(lineSubtotalMinor)}</span>
          </li>
        ))}
      </ul>
      <p className="public-checkout-total">
        Total de productos <strong>{formatPrice(subtotalMinor)}</strong>
      </p>
      <p className="public-checkout-help">El envío cuesta aprox. Bs 5–10. Se coordina por WhatsApp y se paga por separado.</p>
    </section>
  )
}

function CheckoutForm({ products, cart, draft, onDraftChange, onValidated }) {
  const [catalog, setCatalog] = useState({ universities: [], loading: true, error: '' })
  const [universityAttempt, setUniversityAttempt] = useState(0)
  const [availability, setAvailability] = useState(null)
  const [slotAttempt, setSlotAttempt] = useState(0)
  const [errors, setErrors] = useState({})
  const [checking, setChecking] = useState(false)
  const [today] = useState(boliviaDate)
  const form = useRef(null)
  const campusGroup = useRef(null)
  const focusError = useRef(false)
  const checkRequest = useRef(null)
  const { universities, loading, error } = catalog
  const date = isDeliveryDate(draft.deliveryDate, today) ? draft.deliveryDate : ''
  const currentAvailability = availability?.date === date ? availability : null
  const slots = currentAvailability?.slots ?? []
  const loadingSlots = Boolean(date && !currentAvailability)
  const slotError = currentAvailability?.error
  const closedDay = currentAvailability?.isOpenDay === false
  const selectedSlot = slots.includes(draft.requestedFor) ? draft.requestedFor : ''
  const requestedForError = !closedDay && (errors.requestedFor
    || (currentAvailability && !slotError && draft.requestedFor && !selectedSlot ? unavailableSlotMessage : ''))

  useEffect(() => {
    const controller = new AbortController()

    async function loadUniversities() {
      try {
        const universities = await fetchUniversities(controller.signal)
        if (!controller.signal.aborted) setCatalog({ universities, loading: false, error: '' })
      } catch (cause) {
        if (!controller.signal.aborted) setCatalog({ universities: [], loading: false, error: cause.message })
      }
    }

    loadUniversities()
    return () => controller.abort()
  }, [universityAttempt])

  useEffect(() => {
    if (!date) return
    const controller = new AbortController()

    async function loadSlots() {
      try {
        const availability = await fetchSlots(date, controller.signal)
        if (!controller.signal.aborted) setAvailability({ date, ...availability })
      } catch (cause) {
        if (!controller.signal.aborted) setAvailability({ date, slots: [], error: cause.message })
      }
    }

    loadSlots()
    return () => controller.abort()
  }, [date, slotAttempt])

  useEffect(() => () => checkRequest.current?.abort(), [])

  useEffect(() => {
    if (checking || !focusError.current) return
    focusError.current = false
    const field = form.current.querySelector('[aria-invalid="true"]:enabled')
      ?? (errors.requestedFor ? form.current.elements.deliveryDate : null)
    if (!field) return
    field.focus({ preventScroll: true })
    const visibleControl = field.type === 'radio' ? field.closest('label') : field
    visibleControl.scrollIntoView({ block: 'nearest' })
  }, [checking, errors])

  function retryUniversities() {
    campusGroup.current.focus()
    setCatalog({ universities: [], loading: true, error: '' })
    setUniversityAttempt((current) => current + 1)
  }

  function retrySlots() {
    form.current.elements.deliveryDate.focus()
    setAvailability(null)
    setErrors((current) => ({ ...current, requestedFor: undefined }))
    setSlotAttempt((current) => current + 1)
  }

  function updateField(event) {
    const { name, value } = event.target
    if (name === 'deliveryDate') setAvailability(null)
    onDraftChange(name, value)
    setErrors((current) => ({
      ...current,
      [name]: undefined,
      ...(name === 'deliveryDate' && { requestedFor: undefined }),
    }))
  }

  function fieldMessage(name) {
    return name === 'requestedFor' ? requestedForError : errors[name]
  }

  function fieldFeedback(name, hintId) {
    const errorId = fieldMessage(name) && `${name}-error`
    return {
      'aria-invalid': errorId ? true : undefined,
      'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
    }
  }

  function fieldProps(name, hintId) {
    return { id: name, name, value: draft[name], onChange: updateField, ...fieldFeedback(name, hintId) }
  }

  function fieldError(name) {
    return fieldMessage(name) && <small id={`${name}-error`} role="alert">{fieldMessage(name)}</small>
  }

  function showErrors(nextErrors) {
    focusError.current = true
    setErrors(nextErrors)
  }

  async function submit(event) {
    event.preventDefault()
    if (checkRequest.current) return

    const result = validateCheckout(draft, universities, currentAvailability, cart)
    if (!result.order) {
      showErrors(result.errors)
      return
    }
    setErrors({})

    const controller = new AbortController()
    checkRequest.current = controller
    setChecking(true)

    try {
      const confirmedAvailability = await fetchSlots(date, controller.signal)
      if (controller.signal.aborted) return

      setAvailability({ date, ...confirmedAvailability })
      const confirmed = validateCheckout(draft, universities, confirmedAvailability, cart)
      if (confirmed.order) {
        const university = universities.find(({ universityId }) => universityId === confirmed.order.universityId)
        onValidated(confirmed.order, university.name)
      } else {
        showErrors(confirmed.errors)
      }
    } catch (cause) {
      if (!controller.signal.aborted) showErrors({ requestedFor: cause.message })
    } finally {
      checkRequest.current = null
      if (!controller.signal.aborted) setChecking(false)
    }
  }

  return (
    <form ref={form} className="public-checkout-form" noValidate onSubmit={submit}>
      <fieldset className="public-checkout-fields" disabled={checking} aria-label="Formulario de entrega">
        <section className="public-checkout-body" aria-labelledby="checkout-customer-title">
          <h2 className="public-checkout-heading" id="checkout-customer-title">
            <img src={customerIcon} alt="" />
            Datos del cliente
          </h2>
          <div className="public-checkout-grid">
            <div className="public-checkout-field">
              <label htmlFor="name">Nombre completo</label>
              <input {...fieldProps('name')} autoComplete="name" maxLength={100} required />
              {fieldError('name')}
            </div>
            <div className="public-checkout-field">
              <label htmlFor="phone">Teléfono</label>
              <input {...fieldProps('phone')} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={8} placeholder="Ej. 70000000" required />
              {fieldError('phone')}
            </div>
          </div>

          <div className="public-checkout-grid public-checkout-destination">
            <fieldset ref={campusGroup} className="public-checkout-field" tabIndex={-1}>
              <legend>Punto de entrega universitaria</legend>
              {universities.length > 0 && (
                <div className="public-checkout-campuses">
                  {universities.map(({ universityId, name }) => (
                    <label key={universityId}>
                      <input
                        className="public-visually-hidden"
                        type="radio"
                        name="universityId"
                        value={universityId}
                        checked={draft.universityId === universityId}
                        onChange={updateField}
                        required
                        {...fieldFeedback('universityId')}
                      />
                      <span>{name}</span>
                    </label>
                  ))}
                </div>
              )}
              {fieldError('universityId')}
              {loading && <p className="public-checkout-help" role="status">Cargando universidades…</p>}
              {!loading && universities.length === 0 && (
                <div className="public-checkout-lookup">
                  {error
                    ? <p role="alert">{error}</p>
                    : <p role="status">No hay universidades disponibles por el momento.</p>}
                  <button type="button" onClick={retryUniversities}>Reintentar</button>
                </div>
              )}
            </fieldset>
            <div className="public-checkout-field">
              <h2 className="public-checkout-heading">
                <img src={paymentIcon} alt="" />
                Método de pago
              </h2>
              <p className="public-checkout-payment">Pago por QR</p>
            </div>
          </div>

          <div className="public-checkout-grid">
            <div className="public-checkout-field">
              <label htmlFor="deliveryReference">Referencia de entrega</label>
              <input {...fieldProps('deliveryReference')} maxLength={200} required />
              {fieldError('deliveryReference')}
            </div>
            <div className="public-checkout-field">
              <label htmlFor="notes">Notas (opcional)</label>
              <textarea {...fieldProps('notes')} rows={2} maxLength={500} />
              {fieldError('notes')}
            </div>
          </div>

          <div className="public-checkout-grid">
            <div className="public-checkout-field">
              <label htmlFor="deliveryDate">Fecha de entrega</label>
              <input
                {...fieldProps('deliveryDate', date && slots.length === 0
                  ? ['schedule-help', requestedForError && 'requestedFor-error'].filter(Boolean).join(' ')
                  : undefined)}
                type="date" min={today} required
              />
              {fieldError('deliveryDate')}
            </div>
            <div className="public-checkout-field">
              <label htmlFor="requestedFor">Horarios disponibles</label>
              <select {...fieldProps('requestedFor', 'schedule-help')} value={selectedSlot} disabled={slots.length === 0} required>
                <option value="">{closedDay ? 'Sin horarios' : 'Elige un horario'}</option>
                {slots.map((slot) => <option key={slot} value={slot}>{slot.slice(11, 16)}</option>)}
              </select>
              <div id="schedule-help" className="public-checkout-help">
                {!date && 'Selecciona primero una fecha.'}
                {loadingSlots && <p role="status">Consultando horarios…</p>}
                {slotError && <p role="alert">{slotError}</p>}
                {currentAvailability && !slotError && slots.length === 0 && (
                  <p role="status">{closedDay ? closedDayMessage : 'No hay horarios disponibles para esta fecha.'}</p>
                )}
              </div>
              {currentAvailability && !closedDay && slots.length === 0 && (
                <button type="button" onClick={retrySlots}>Reintentar horarios</button>
              )}
              {fieldError('requestedFor')}
            </div>
          </div>

          <CheckoutSummary products={products} cart={cart} />
          {errors.items && <p role="alert">{errors.items}</p>}
        </section>

        <div className="public-checkout-actions">
          <a href={CART_HASH}>Volver al carrito</a>
          <button type="submit" disabled={loadingSlots || closedDay || universities.length === 0}>
            {checking ? 'Verificando horario…' : 'Revisar pedido'}
          </button>
        </div>
      </fieldset>
    </form>
  )
}

export default function Checkout(props) {
  return (
    <div className="public-checkout-panel">
      <div className="public-checkout-title"><h1 tabIndex={-1}>Finalizar pedido</h1></div>
      {props.cart.size > 0 ? (
        <CheckoutForm {...props} />
      ) : (
        <div className="public-checkout-empty">
          <p>Tu carrito está vacío.</p>
          <a className="public-action" href={MENU_HASH}>Volver a Menú</a>
        </div>
      )}
    </div>
  )
}
