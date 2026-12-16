import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateCheckout } from '../src/checkout.js'
import { createOrderAttempt } from '../src/services/orders.js'

const productId = '8507c03c-a41e-4451-b32a-21821d56b728'
const universities = [{ universityId: 'udi', name: 'UDI' }]
const draft = {
  name: 'Ejemplo',
  phone: '70000000',
  universityId: 'udi',
  deliveryReference: 'Puerta principal',
  notes: 'Sin picante',
  deliveryDate: '2026-12-05',
  requestedFor: '2026-12-05T12:30:00-04:00',
}

const receipt = {
  publicId: 'PM-0A1B2C3D4E5F678901',
  trackingToken: 'A'.repeat(43),
  orderStatus: 'pending',
  paymentStatus: 'pending',
  foodTotalMinor: 3350,
}

function prepareOrder() {
  const cart = new Map([[productId, 2]])
  const now = Date.parse('2026-12-04T10:00:00-04:00')
  const availability = { isOpenDay: true, slots: [draft.requestedFor] }
  const { order } = validateCheckout(draft, universities, availability, cart, now)
  return order
}

test('preparar el intento no envía, bloquea el doble clic y consume el intento tras el 201', async (context) => {
  const response = Promise.withResolvers()
  const fetch = context.mock.method(globalThis, 'fetch', () => response.promise)
  const submit = createOrderAttempt(prepareOrder())

  assert.equal(fetch.mock.callCount(), 0)
  const result = submit()
  assert.equal(submit(), null)
  assert.equal(fetch.mock.callCount(), 1)
  const [url, request] = fetch.mock.calls[0].arguments
  assert.equal(url, '/api/orders')
  assert.equal(request.method, 'POST')
  assert.equal(request.headers['Content-Type'], 'application/json')
  assert.match(request.headers['Idempotency-Key'], /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/)
  assert.deepEqual(JSON.parse(request.body), {
    customer: { name: 'Ejemplo', phone: '70000000' },
    universityId: 'udi',
    deliveryReference: 'Puerta principal',
    notes: 'Sin picante',
    requestedFor: '2026-12-05T12:30:00-04:00',
    items: [{ productId, quantity: 2 }],
  })

  response.resolve(Response.json(receipt, { status: 201 }))
  assert.deepEqual((await result).receipt, {
    publicId: receipt.publicId,
    trackingToken: receipt.trackingToken,
    paymentStatus: 'pending',
    foodTotalMinor: 3350,
  })
  assert.equal(submit(), null)
  assert.equal(fetch.mock.callCount(), 1)
})

test('reintenta una respuesta perdida o inválida con la clave y el cuerpo originales', async (context) => {
  const fetch = context.mock.method(globalThis, 'fetch', async () => Response.json(receipt, { status: 201 }))
  fetch.mock.mockImplementationOnce(async () => { throw new TypeError('Fallo de red') }, 0)
  fetch.mock.mockImplementationOnce(async () => Response.json({ ...receipt, foodTotalMinor: '3350' }, { status: 201 }), 1)
  const order = prepareOrder()
  const submit = createOrderAttempt(order)
  const originalBody = JSON.stringify(order)

  assert.equal((await submit()).uncertain, true)
  order.deliveryReference = 'Una referencia modificada'
  assert.equal((await submit()).uncertain, true)
  assert.equal((await submit()).receipt.foodTotalMinor, 3350)
  assert.equal(fetch.mock.callCount(), 3)
  const [, original] = fetch.mock.calls[0].arguments
  assert.equal(original.body, originalBody)
  for (const { arguments: [, retry] } of fetch.mock.calls.slice(1)) {
    assert.equal(retry.body, original.body)
    assert.equal(retry.headers['Idempotency-Key'], original.headers['Idempotency-Key'])
  }
})

test('expone en la revisión los mensajes públicos de un rechazo de Express', async (context) => {
  const error = {
    code: 'VALIDATION_ERROR',
    message: 'Revisa los campos indicados.',
    details: [{ field: 'universityId', message: 'La universidad no está habilitada.' }],
  }
  context.mock.method(globalThis, 'fetch', async () => Response.json({ error }, { status: 422 }))
  const submit = createOrderAttempt(prepareOrder())

  assert.deepEqual(await submit(), {
    message: error.message,
    details: [error.details[0].message],
    uncertain: false,
  })
})
