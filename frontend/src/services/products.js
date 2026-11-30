const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const pageSize = 6
const fallbackMessage = 'No se pudieron cargar los productos. Intenta de nuevo.'

function isProduct(product) {
  return typeof product?.productId === 'string'
    && typeof product.name === 'string'
    && typeof product.category?.name === 'string'
    && Number.isSafeInteger(product.priceMinor)
    && product.priceMinor >= 0
    && typeof product.available === 'boolean'
}

export async function fetchProducts(offset, signal) {
  const params = new URLSearchParams({ limit: pageSize, offset })
  let response
  let body

  try {
    response = await fetch(`${apiBaseUrl}/api/products?${params}`, {
      headers: { Accept: 'application/json' },
      signal,
    })
    body = await response.json()
  } catch {
    throw new Error(fallbackMessage)
  }

  if (!response.ok) {
    const message = body?.error?.message
    throw new Error(typeof message === 'string' && message.trim() ? message : fallbackMessage)
  }

  const nextOffset = body?.nextOffset
  const hasValidNextOffset = nextOffset === null
    || (Number.isSafeInteger(nextOffset) && nextOffset > offset)

  if (!Array.isArray(body?.products) || !body.products.every(isProduct) || !hasValidNextOffset) {
    throw new Error(fallbackMessage)
  }

  return { products: body.products, nextOffset }
}
