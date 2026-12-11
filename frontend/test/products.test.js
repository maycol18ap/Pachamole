import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchProducts, productPhotoUrl } from '../src/services/products.js'

const product = {
  productId: '8507c03c-a41e-4451-b32a-21821d56b728',
  name: 'El Originario',
  category: { slug: 'snacks', name: 'Snacks' },
  priceMinor: 1400,
  available: false,
}

test('solicita el offset indicado y conserva el cursor y los productos agotados', async (context) => {
  const signal = new AbortController().signal
  const page = { products: [product], nextOffset: 18 }
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json(page))

  assert.deepEqual(await fetchProducts(12, signal), page)
  assert.deepEqual(request.mock.calls[0].arguments, [
    'http://localhost:3000/api/products?limit=6&offset=12',
    { headers: { Accept: 'application/json' }, signal },
  ])
})

test('acepta un catálogo vacío sin cursor', async (context) => {
  const page = { products: [], nextOffset: null }
  context.mock.method(globalThis, 'fetch', async () => Response.json(page))

  assert.deepEqual(await fetchProducts(0), page)
})

test('conserva la ficha publicada por Express y resuelve la foto en la API', async (context) => {
  const imageUrl = `/api/products/${product.productId}/photo/${'a'.repeat(64)}`
  const page = {
    products: [{ ...product, description: 'Ficha oficial', imageAlt: 'Foto del plato', imageUrl }],
    nextOffset: null,
  }
  context.mock.method(globalThis, 'fetch', async () => Response.json(page))

  assert.deepEqual(await fetchProducts(0), page)
  assert.equal(productPhotoUrl(imageUrl), `http://localhost:3000${imageUrl}`)
  assert.equal(productPhotoUrl(null), null)
})

test('usa el mensaje público de un error HTTP de Express', async (context) => {
  const body = { error: { code: 'INTERNAL_ERROR', message: 'Ocurrió un error interno.' } }
  context.mock.method(globalThis, 'fetch', async () => Response.json(body, { status: 500 }))

  await assert.rejects(fetchProducts(0), { message: body.error.message })
})

test('muestra el mensaje local si falla la red', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch')
  })

  await assert.rejects(fetchProducts(0), { message: 'No se pudieron cargar los productos. Intenta de nuevo.' })
})

test('rechaza una respuesta que no se puede leer como JSON', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => new Response('<html></html>'))

  await assert.rejects(fetchProducts(0), { message: 'No se pudieron cargar los productos. Intenta de nuevo.' })
})

test('rechaza un cursor estancado y filas inválidas', async (context) => {
  const request = context.mock.method(globalThis, 'fetch', async () => {
    return Response.json({ products: [product], nextOffset: 6 })
  })
  const error = { message: 'No se pudieron cargar los productos. Intenta de nuevo.' }
  await assert.rejects(fetchProducts(6), error)

  request.mock.mockImplementation(async () => {
    return Response.json({ products: [{ ...product, priceMinor: -1 }], nextOffset: null })
  })
  await assert.rejects(fetchProducts(0), error)

  request.mock.mockImplementation(async () => {
    return Response.json({ products: [{ ...product, category: { name: 'Snacks' } }], nextOffset: null })
  })
  await assert.rejects(fetchProducts(0), error)
})
