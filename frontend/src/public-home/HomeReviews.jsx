import { useEffect, useState } from 'react'
import { TRACK_ORDER_HASH } from '../public-navigation.js'
import { fetchPublishedReviews } from '../services/reviews.js'

export default function HomeReviews() {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetchPublishedReviews(signal).then((reviews) => {
      if (!signal.aborted) setResult({ reviews })
    }).catch((cause) => {
      if (!signal.aborted) setResult({ error: cause.message })
    })
    return () => controller.abort()
  }, [attempt])

  return (
    <section className="public-home-reviews" aria-labelledby="home-reviews-title">
      <div className="public-home-reviews-heading">
        <div>
          <h2 id="home-reviews-title">Reseñas</h2>
          <p>Lo que dicen los clientes de Pachamole sobre el sabor y la experiencia</p>
        </div>
        <a className="public-home-write-review" href={TRACK_ORDER_HASH}>
          <span aria-hidden="true">+</span> Escribir reseña
        </a>
      </div>
      {!result && <p role="status">Cargando reseñas…</p>}
      {result?.error && (
        <div>
          <p role="alert">{result.error}</p>
          <button className="public-home-action" type="button" onClick={() => {
            setResult(null)
            setAttempt((current) => current + 1)
          }}>
            Reintentar
          </button>
        </div>
      )}
      {result?.reviews?.length === 0 && <p>Aún no hay reseñas publicadas.</p>}
      {result?.reviews?.length > 0 && (
        <ul className="public-home-review-grid">
          {result.reviews.map(({ rating, comment, authorName }, index) => {
            const signature = authorName?.trim() || 'Cliente de Pachamole'
            const [initial] = signature
            return (
              <li key={index} className="public-home-review">
                <span className="public-visually-hidden">{rating} de 5 estrellas</span>
                <span className="public-home-review-stars" aria-hidden="true">{'★'.repeat(rating)}{'☆'.repeat(5 - rating)}</span>
                <blockquote>{comment}</blockquote>
                <div className="public-home-review-author">
                  <span aria-hidden="true">{initial.toLocaleUpperCase('es-BO')}</span>
                  {signature}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
