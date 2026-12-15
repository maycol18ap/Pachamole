import { useRef, useState } from 'react'
import trackingMascot from './assets/tracking/pacha_rastreo.svg'
import { resolveTrackingInput } from './tracking-input.js'
import './public-track-order.css'

export default function TrackOrderPage() {
  const input = useRef(null)
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    const result = resolveTrackingInput(input.current.value, window.location)
    if (result.hash) {
      window.location.hash = result.hash
    } else {
      setError(result.error)
      input.current.focus()
    }
  }

  return (
    <>
      <img className="public-track-order-mascot" src={trackingMascot} width="268" height="179" alt="" />
      <section className="public-checkout-panel public-track-order-card" aria-labelledby="track-order-title">
        <div className="public-checkout-title">
          <h1 id="track-order-title" tabIndex={-1}>Rastrea tu Pedido</h1>
          <p>Pega el enlace privado que guardaste al hacer tu pedido</p>
        </div>
        <form className="public-track-order-form" noValidate onSubmit={submit}>
          <div className="public-checkout-field">
            <label htmlFor="tracking-input">Enlace de seguimiento</label>
            <div className="public-track-order-input">
              <span className="public-search-icon" aria-hidden="true" />
              <input
                ref={input}
                id="tracking-input"
                type="text"
                placeholder="Pega aquí tu enlace"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'tracking-input-error' : undefined}
                onChange={() => setError('')}
              />
            </div>
            {error && <p id="tracking-input-error" role="alert">{error}</p>}
          </div>
          <button type="submit">Buscar</button>
        </form>
      </section>
    </>
  )
}
