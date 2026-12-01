import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { fetchTrackedOrder } from '../src/services/orders.js'

const order = {
  publicId: 'PM-DEMO-001',
  orderStatus: 'preparing',
  paymentStatus: 'verified',
  foodTotalMinor: 3350,
}

test('consulta por token, conserva ambos estados de Express y usa los campos permitidos', async (context) => {
  const token = randomBytes(32).toString('base64url')
  const signal = new AbortController().signal
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json({
    ...order,
    customer: { name: 'Cliente de prueba' },
  }))

  assert.deepEqual(await fetchTrackedOrder(token, signal), order)
  assert.equal(request.mock.callCount(), 1)
  const [url, options] = request.mock.calls[0].arguments
  assert.ok(url === `http://localhost:3000/api/orders/track/${token}`, 'Debe consultar por el token recibido')
  assert.deepEqual(options, { headers: { Accept: 'application/json' }, signal })
})

test('distingue el 404 de Express al usar el ID público y rechaza rutas fuera del formato', async (context) => {
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { code: 'NOT_FOUND', message: 'Pedido no encontrado.' },
  }, { status: 404 }))

  assert.equal(await fetchTrackedOrder(order.publicId), null)
  assert.equal(await fetchTrackedOrder('otro/pedido'), null)
  assert.equal(request.mock.callCount(), 1)
})

test('devuelve un error local si falla la conexión o la respuesta no trae el total esperado', async (context) => {
  const token = randomBytes(32).toString('base64url')
  const request = context.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  const error = { message: 'No pudimos consultar el pedido. Comprueba tu conexión e inténtalo de nuevo.' }
  await assert.rejects(fetchTrackedOrder(token), error)

  request.mock.mockImplementation(async () => Response.json({ ...order, foodTotalMinor: '3350' }))
  await assert.rejects(fetchTrackedOrder(token), error)
})
