import { useEffect, useRef, useState } from 'react'
import { submitOrderReview } from './services/reviews.js'

export default function OrderReviewForm({ token, alreadySubmitted }) {
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)

  useEffect(() => () => request.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    if (request.current || submitted || alreadySubmitted) return

    const fields = new FormData(event.currentTarget)
    const comment = fields.get('comment').trim()
    const authorName = fields.get('authorName').trim()
    if (!comment) {
      setError('Escribe un comentario sobre tu experiencia.')
      return
    }

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError('')
    try {
      await submitOrderReview(token, {
        rating: Number(fields.get('rating')), comment, ...(authorName && { authorName }),
      }, controller.signal)
      if (!controller.signal.aborted) setSubmitted(true)
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return (
    <section className="public-order-review-form public-checkout-summary" aria-labelledby="leave-review-title">
      <h2 id="leave-review-title">Deja tu reseña</h2>
      {submitted || alreadySubmitted ? (
        <p role="status">
          Gracias por tu reseña. {submitted ? 'La publicaremos cuando sea aprobada.' : 'La moderación está a cargo de administración.'}
        </p>
      ) : (
        <form onSubmit={submit}>
          <fieldset className="public-checkout-fields public-order-review-fields" disabled={pending}>
            <div className="public-checkout-field">
              <label htmlFor="review-rating">Calificación</label>
              <select id="review-rating" name="rating" defaultValue="" required>
                <option value="" disabled>Elige una calificación</option>
                <option value="5">5 estrellas</option>
                <option value="4">4 estrellas</option>
                <option value="3">3 estrellas</option>
                <option value="2">2 estrellas</option>
                <option value="1">1 estrella</option>
              </select>
            </div>
            <div className="public-checkout-field">
              <label htmlFor="review-author-name">Nombre que se mostrará en Inicio (opcional)</label>
              <input id="review-author-name" name="authorName" type="text" maxLength={40} aria-describedby="review-author-help" />
              <p id="review-author-help" className="public-checkout-help">
                Usa tu primer nombre o un alias. Se publicará junto a tu reseña si se aprueba.
              </p>
            </div>
            <div className="public-checkout-field">
              <label htmlFor="review-comment">Comentario</label>
              <textarea id="review-comment" name="comment" rows="4" maxLength="500" required aria-describedby="review-help" />
              <p id="review-help" className="public-checkout-help">Hasta 500 caracteres. Evita incluir datos personales porque la reseña podrá publicarse en Inicio.</p>
            </div>
            {error && <p role="alert">{error}</p>}
            <button type="submit" className="public-tracking-pill public-tracking-primary">
              {pending ? 'Enviando reseña…' : 'Enviar reseña'}
            </button>
          </fieldset>
        </form>
      )}
    </section>
  )
}
