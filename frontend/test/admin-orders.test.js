import assert from 'node:assert/strict'
import { test } from 'node:test'
import { updateAdminOrder } from '../src/services/admin.js'

const id = '2e1bf734-304c-4b59-9648-93276c3f03b7'
const publicId = 'PM-DEMO-001'

test('envía cada operación por separado y devuelve el estado que confirma Express', async (context) => {
  const signal = new AbortController().signal
  const request = context.mock.method(globalThis, 'fetch')
  const verified = { publicId, orderStatus: 'pending', paymentStatus: 'verified' }

  for (const [resource, payload, confirmed] of [
    ['payment', { paymentStatus: 'verified', creditedAmountMinor: 2800, bankReference: 'DEMO-001' }, verified],
    ['status', { orderStatus: 'preparing' }, { ...verified, orderStatus: 'preparing' }],
    ['status', { orderStatus: 'ready' }, { ...verified, orderStatus: 'ready' }],
    ['delivery', { method: 'walking' }, { publicId, method: 'walking', coordinationNotes: null }],
    ['status', { orderStatus: 'on_the_way' }, { ...verified, orderStatus: 'on_the_way' }],
    ['status', { orderStatus: 'delivered' }, { ...verified, orderStatus: 'delivered' }],
  ]) {
    request.mock.mockImplementationOnce(async () => Response.json(confirmed))
    assert.deepEqual(await updateAdminOrder(id, resource, payload, signal), confirmed)

    const [url, options] = request.mock.calls.at(-1).arguments
    assert.equal(url, `http://localhost:3000/api/admin/orders/${id}/${resource}`)
    assert.deepEqual(options, {
      method: 'PATCH', credentials: 'include', signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    })
  }
  assert.equal(request.mock.callCount(), 6)
})

test('propaga los rechazos de Express sin reintentar', async (context) => {
  const request = context.mock.method(globalThis, 'fetch')

  for (const [orderStatus, message] of [
    ['preparing', 'El pago debe estar verificado.'],
    ['on_the_way', 'El pedido requiere un método de entrega antes del despacho.'],
  ]) {
    request.mock.mockImplementationOnce(async () => Response.json({ error: { message } }, { status: 409 }))
    await assert.rejects(updateAdminOrder(id, 'status', { orderStatus }), { status: 409, message })
  }
  assert.equal(request.mock.callCount(), 2)
})
