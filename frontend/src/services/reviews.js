import { apiBaseUrl, fetchApiJson, publicErrorMessage } from './api.js'

export async function fetchPublishedReviews(signal) {
  const message = 'No pudimos cargar las reseñas. Inténtalo de nuevo.'
  const body = await fetchApiJson('/api/reviews', signal, message)
  if (!Array.isArray(body?.reviews) || body.reviews.some((review) =>
    !Number.isInteger(review?.rating) || review.rating < 1 || review.rating > 5 || typeof review.comment !== 'string'
    || (review.authorName != null && typeof review.authorName !== 'string')
  )) throw new Error(message)
  return body.reviews
}

export async function submitOrderReview(token, review, signal) {
  const message = 'No pudimos confirmar el envío de tu reseña. Inténtalo de nuevo.'
  const response = await fetch(`${apiBaseUrl}/api/orders/track/${encodeURIComponent(token)}/review`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(review),
  }).catch(() => { throw new Error(message) })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(publicErrorMessage(body, message))
  if (body?.reviewSubmitted !== true) throw new Error(message)
}
