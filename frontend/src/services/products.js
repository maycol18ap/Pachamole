import { apiBaseUrl, fetchApiJson } from './api.js'

const pageSize = 6
const fallbackMessage = 'No se pudieron cargar los productos. Intenta de nuevo.'

function isProduct(product) {
  return typeof product?.productId === 'string'
    && typeof product.name === 'string'
    && typeof product.category?.slug === 'string'
    && typeof product.category?.name === 'string'
    && Number.isSafeInteger(product.priceMinor)
    && product.priceMinor >= 0
    && typeof product.available === 'boolean'
    && [product.description, product.imageAlt, product.imageUrl].every(
      (field) => field == null || typeof field === 'string',
    )
}

export function productPhotoUrl(path) {
  return typeof path === 'string' && path.startsWith('/api/products/') ? apiBaseUrl + path : null
}

export async function fetchProducts(offset, signal) {
  const params = new URLSearchParams({ limit: pageSize, offset })
  const body = await fetchApiJson(`/api/products?${params}`, signal, fallbackMessage)

  const nextOffset = body?.nextOffset
  const hasValidNextOffset = nextOffset === null
    || (Number.isSafeInteger(nextOffset) && nextOffset > offset)

  if (!Array.isArray(body?.products) || !body.products.every(isProduct) || !hasValidNextOffset) {
    throw new Error(fallbackMessage)
  }

  return { products: body.products, nextOffset }
}
