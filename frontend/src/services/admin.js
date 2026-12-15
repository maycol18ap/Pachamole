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

export async function fetchAdminReviews({ status, limit, offset }, signal) {
  const query = new URLSearchParams({ status, limit, offset })
  const message = 'No pudimos consultar las reseñas. Inténtalo de nuevo.'
  const response = await request(`/reviews?${query}`, { signal }, message)
  const page = await response.json().catch(() => null)
  if (!Array.isArray(page?.reviews) || (page.nextOffset !== null && !Number.isSafeInteger(page.nextOffset))) {
    throw new Error(message)
  }
  return page
}

export async function moderateAdminReview(orderId, status, signal) {
  const message = 'No pudimos confirmar el cambio. Actualiza la lista antes de volver a intentarlo.'
  const response = await request(`/reviews/${encodeURIComponent(orderId)}`, {
    method: 'PATCH', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
  }, message)
  const saved = await response.json().catch(() => null)
  if (saved?.status !== status) throw new Error(message)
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

export async function fetchAdminProductCatalog(signal) {
  const products = []
  let offset = 0
  while (offset !== null) {
    const page = await fetchAdminProducts(100, offset, signal)
    if (!Array.isArray(page?.products)
      || (page.nextOffset !== null && (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset))) {
      throw new Error('No pudimos consultar los productos.')
    }
    products.push(...page.products)
    offset = page.nextOffset
  }
  return products
}

export async function fetchAdminAnalytics({ groupBy, limit, offset }, signal) {
  const query = new URLSearchParams({ groupBy, limit, offset })
  const message = 'No pudimos consultar las estadísticas. Inténtalo de nuevo.'
  const response = await request(`/analytics?${query}`, { signal }, message)
  const page = await response.json().catch(() => null)
  if (!Array.isArray(page?.rows)
    || (page.nextOffset !== null && (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset))) {
    throw new Error(message)
  }
  return page
}

export async function fetchAdminAnalyticsSummary(period, signal) {
  const query = new URLSearchParams({ period })
  const message = 'No pudimos consultar el resumen de ventas. Inténtalo de nuevo.'
  const response = await request(`/analytics/summary?${query}`, { signal }, message)
  const summary = await response.json().catch(() => null)
  if (!summary?.current?.totals || !summary?.previous?.totals || !summary?.daily?.length
    || !Array.isArray(summary.daily) || !Array.isArray(summary.universities) || !Array.isArray(summary.topProducts)) {
    throw new Error(message)
  }
  return summary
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

export async function fetchAdminExamNotice(signal) {
  const message = 'No pudimos consultar el aviso de exámenes.'
  const response = await request('/home-exam-notice', { signal }, message)
  return readExamVisibility(response, message)
}

export async function saveAdminExamNotice(visible, signal) {
  const message = 'No pudimos confirmar el cambio del aviso. Inténtalo de nuevo.'
  const response = await request('/home-exam-notice', {
    method: 'PATCH', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visible }),
  }, message)
  return readExamVisibility(response, message)
}

async function readExamVisibility(response, message) {
  const notice = await response.json().catch(() => null)
  if (typeof notice?.visible !== 'boolean') throw new Error(message)
  return notice.visible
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
