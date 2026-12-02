import { apiBaseUrl, publicErrorMessage } from './api.js'

async function request(path, options, fallbackMessage) {
  const response = await fetch(`${apiBaseUrl}/api/admin${path}`, {
    ...options,
    credentials: 'include',
  }).catch(() => { throw new Error(fallbackMessage) })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const error = new Error(publicErrorMessage(body, fallbackMessage))
    error.status = response.status
    throw error
  }
  return response
}

export function loginAdmin(username, password, signal) {
  return request('/login', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  }, 'No pudimos iniciar sesión. Inténtalo de nuevo.')
}

export function logoutAdmin(signal) {
  return request('/logout', { method: 'POST', signal }, 'No pudimos cerrar sesión. Inténtalo de nuevo.')
}

export async function fetchAdminOrders({ view, orderStatus, paymentStatus, limit, offset }, signal) {
  const query = new URLSearchParams({ view, limit, offset })
  if (orderStatus) query.set('orderStatus', orderStatus)
  if (paymentStatus) query.set('paymentStatus', paymentStatus)

  const message = 'No pudimos consultar los pedidos. Inténtalo de nuevo.'
  const response = await request(`/orders?${query}`, { signal }, message)
  return response.json().catch(() => { throw new Error(message) })
}

export async function fetchAdminReceipt(id, receiptId, signal) {
  const path = `/orders/${encodeURIComponent(id)}/receipts/${encodeURIComponent(receiptId)}`
  const response = await request(path, { signal }, 'No pudimos abrir el comprobante. Inténtalo de nuevo.')
  return response.blob()
}
