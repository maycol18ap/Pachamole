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
    if (Array.isArray(body?.error?.details)) error.details = body.error.details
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

export async function updateAdminOrder(id, resource, data, signal) {
  const message = 'No pudimos confirmar el cambio. Actualiza los pedidos antes de volver a intentarlo.'
  const response = await request(`/orders/${encodeURIComponent(id)}/${resource}`, {
    method: 'PATCH', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }, message)
  return response.json().catch(() => { throw new Error(message) })
}

export async function fetchAdminProducts(limit, offset, signal) {
  const query = new URLSearchParams({ limit, offset })
  const message = 'No pudimos consultar los productos. Inténtalo de nuevo.'
  const response = await request(`/products?${query}`, { signal }, message)
  return response.json().catch(() => { throw new Error(message) })
}

export async function saveAdminProduct(product, photo, signal) {
  const method = product.productId ? 'PATCH' : 'POST'
  const message = 'No pudimos guardar el producto. Inténtalo de nuevo.'
  let options = { method, signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(product) }
  if (photo) {
    const body = new FormData()
    body.append('product', JSON.stringify(product))
    body.append('photo', photo)
    options = { method, signal, body }
  }
  await request('/products', options, message)
}

export async function fetchAdminHomeBanners(limit, offset, signal) {
  const query = new URLSearchParams({ limit, offset })
  const message = 'No pudimos consultar la publicidad de Inicio.'
  const response = await request(`/home-banners?${query}`, { signal }, message)
  return response.json().catch(() => { throw new Error(message) })
}

export async function saveAdminHomeBanner(bannerId, banner, image, signal) {
  const path = bannerId ? `/home-banners/${encodeURIComponent(bannerId)}` : '/home-banners'
  const method = bannerId ? 'PATCH' : 'POST'
  const message = 'No pudimos guardar el anuncio. Inténtalo de nuevo.'
  if (image) {
    const body = new FormData()
    body.append('banner', JSON.stringify(banner))
    body.append('image', image)
    await request(path, { method, body, signal }, message)
  } else {
    await request(path, {
      method, signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(banner),
    }, message)
  }
}
