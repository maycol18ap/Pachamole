import { apiBaseUrl, fetchApiJson, publicErrorMessage } from './api.js'

const fallbackMessage = 'No pudimos confirmar el registro del pedido.'
const rejectedStatuses = new Set([400, 409, 413, 415, 422])
const trackingError = 'No pudimos consultar el pedido. Comprueba tu conexión e inténtalo de nuevo.'
const receiptError = 'No pudimos enviar el comprobante. Inténtalo de nuevo.'
const unconfirmedReceipt = 'No pudimos confirmar si se recibió el comprobante. Si lo envías otra vez, podrías adjuntarlo dos veces.'

export async function fetchTrackedOrder(token, signal) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]+$/.test(token)) return null

  let body
  try {
    body = await fetchApiJson(`/api/orders/track/${token}`, signal, trackingError)
  } catch (error) {
    if (error.status === 404) return null
    throw new Error(trackingError, { cause: error })
  }

  const { publicId, orderStatus, paymentStatus, foodTotalMinor } = body ?? {}
  if (typeof publicId !== 'string' || !publicId.trim()
    || typeof orderStatus !== 'string' || typeof paymentStatus !== 'string'
    || !Number.isSafeInteger(foodTotalMinor) || foodTotalMinor < 0) {
    throw new Error(trackingError)
  }

  return {
    publicId,
    orderStatus,
    paymentStatus,
    foodTotalMinor,
    ...(body.paymentQrAvailable === true && { paymentQrAvailable: true }),
    ...(body.reviewSubmitted === true && { reviewSubmitted: true }),
  }
}

export function paymentQrUrl(token) {
  return `${apiBaseUrl}/api/orders/track/${encodeURIComponent(token)}/payment-qr`
}

export async function uploadOrderReceipt(token, file, signal) {
  const formData = new FormData()
  formData.append('receipt', file)

  let response
  try {
    response = await fetch(`${apiBaseUrl}/api/orders/track/${encodeURIComponent(token)}/receipt`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: formData,
      signal,
    })
  } catch {
    throw Object.assign(new Error(unconfirmedReceipt), { uncertain: true })
  }

  const data = await response.json().catch(() => null)
  if (response.status === 201 && data?.orderStatus === 'pending' && data?.paymentStatus === 'under_review') {
    const { orderStatus, paymentStatus } = data
    return { orderStatus, paymentStatus }
  }

  const storageRejected = response.status === 503 && data?.error?.code === 'MEDIA_STORAGE_UNAVAILABLE'
  const uncertain = response.ok || (response.status >= 500 && !storageRejected)
  const message = uncertain ? unconfirmedReceipt : publicErrorMessage(data, receiptError)
  const error = new Error(message)
  error.status = response.status
  error.uncertain = uncertain
  throw error
}

function isValidReceipt(body) {
  return typeof body?.publicId === 'string' && body.publicId.trim()
    && typeof body.trackingToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(body.trackingToken)
    && body.orderStatus === 'pending' && body.paymentStatus === 'pending'
    && Number.isSafeInteger(body.foodTotalMinor) && body.foodTotalMinor >= 0
}

async function postOrder(key, body) {
  let response
  let data
  try {
    response = await fetch(`${apiBaseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body,
    })
    data = await response.json()
  } catch {
    return { message: fallbackMessage, uncertain: true }
  }

  if (response.status === 201 && isValidReceipt(data)) {
    const { publicId, trackingToken, foodTotalMinor, paymentStatus } = data
    return { receipt: { publicId, trackingToken, foodTotalMinor, paymentStatus } }
  }

  const details = Array.isArray(data?.error?.details) ? data.error.details : []
  return {
    message: publicErrorMessage(data, fallbackMessage),
    details: details.map((detail) => detail?.message).filter((message) => typeof message === 'string' && message.trim()),
    uncertain: !rejectedStatuses.has(response.status),
  }
}

export function createOrderAttempt(order) {
  const key = crypto.randomUUID()
  const body = JSON.stringify(order)
  let locked = false

  return function submit() {
    if (locked) return null
    locked = true
    return postOrder(key, body).then((result) => {
      if (!result.receipt) locked = false
      return result
    })
  }
}
