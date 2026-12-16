import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { fetchTrackedOrder, paymentQrUrl, uploadOrderReceipt } from '../src/services/orders.js'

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
  assert.ok(url === `/api/orders/track/${token}`, 'Debe consultar por el token recibido')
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

test('conserva la disponibilidad opcional del QR y construye la ruta del pedido', async (context) => {
  const token = randomBytes(32).toString('base64url')
  const pendingOrder = { ...order, orderStatus: 'pending', paymentStatus: 'pending', paymentQrAvailable: true }
  context.mock.method(globalThis, 'fetch', async () => Response.json(pendingOrder))

  assert.deepEqual(await fetchTrackedOrder(token), pendingOrder)
  assert.ok(paymentQrUrl(token) === `/api/orders/track/${token}/payment-qr`)
})

test('conserva el indicador de reseña sin exponer campos de moderación en seguimiento', async (context) => {
  const token = randomBytes(32).toString('base64url')
  const delivered = { ...order, orderStatus: 'delivered', reviewSubmitted: true }
  context.mock.method(globalThis, 'fetch', async () => Response.json({
    ...delivered, review: { status: 'pending', comment: 'Comentario ficticio' },
  }))
  assert.deepEqual(await fetchTrackedOrder(token), delivered)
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

test('envía el comprobante como multipart y devuelve los estados del 201', async (context) => {
  const token = randomBytes(32).toString('base64url')
  const signal = new AbortController().signal
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'ficticio.jpg', { type: 'image/jpeg' })
  const statuses = { orderStatus: 'pending', paymentStatus: 'under_review' }
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json({
    publicId: order.publicId, ...statuses,
  }, { status: 201 }))

  assert.deepEqual(await uploadOrderReceipt(token, file, signal), statuses)
  assert.equal(request.mock.callCount(), 1)
  const [url, options] = request.mock.calls[0].arguments
  assert.ok(url === `/api/orders/track/${token}/receipt`, 'Debe subir por el token recibido')
  assert.equal(options.method, 'POST')
  assert.deepEqual(options.headers, { Accept: 'application/json' })
  assert.equal(options.signal, signal)
  assert.ok(options.body instanceof FormData)
  assert.deepEqual([...options.body], [['receipt', file]])
})

test('conserva los mensajes de validación y de rechazo de Storage', async (context) => {
  const token = randomBytes(32).toString('base64url')
  const file = new File(['contenido inválido'], 'ficticio.png', { type: 'image/png' })
  const request = context.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 409 }))
  await assert.rejects(uploadOrderReceipt(token, file), { status: 409, uncertain: false })

  const message = 'El comprobante debe ser una imagen JPG o PNG válida.'
  request.mock.mockImplementation(async () => Response.json({ error: { message } }, { status: 415 }))
  await assert.rejects(uploadOrderReceipt(token, file), { status: 415, message, uncertain: false })
  const storageError = { code: 'MEDIA_STORAGE_UNAVAILABLE', message: 'El almacenamiento privado de pagos no está disponible.' }
  request.mock.mockImplementation(async () => Response.json({ error: storageError }, { status: 503 }))
  await assert.rejects(uploadOrderReceipt(token, file), { status: 503, message: storageError.message, uncertain: false })
  assert.equal(request.mock.callCount(), 3)
})

test('una subida sin confirmación no se reenvía automáticamente', async (context) => {
  const token = randomBytes(32).toString('base64url')
  const file = new File(['comprobante ficticio'], 'ficticio.png', { type: 'image/png' })
  const request = context.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch')
  })

  const message = /No pudimos confirmar si se recibió el comprobante/
  await assert.rejects(uploadOrderReceipt(token, file), { message, uncertain: true })
  assert.equal(request.mock.callCount(), 1)
  request.mock.mockImplementation(async () => new Response(null, { status: 201 }))
  await assert.rejects(uploadOrderReceipt(token, file), { message, status: 201, uncertain: true })
  assert.equal(request.mock.callCount(), 2)
})
