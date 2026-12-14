import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchAdminOrders, fetchAdminReceipt, updateAdminOrder } from '../src/services/admin.js'

const id = '2e1bf734-304c-4b59-9648-93276c3f03b7'
const publicId = 'PM-DEMO-001'

test('consulta la página de historial con ambos filtros y la sesión de Express', async (context) => {
  const signal = new AbortController().signal
  const page = { orders: [], nextOffset: null, attentionCount: 3 }
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json(page))

  assert.deepEqual(await fetchAdminOrders({
    view: 'history', orderStatus: 'cancelled', paymentStatus: 'refund_pending', limit: 20, offset: 20,
  }, signal), page)

  const [url, options] = request.mock.calls[0].arguments
  assert.equal(new URL(url, 'https://pachamole.example.test').pathname, '/api/admin/orders')
  assert.deepEqual(Object.fromEntries(new URL(url, 'https://pachamole.example.test').searchParams), {
    view: 'history', limit: '20', offset: '20', orderStatus: 'cancelled', paymentStatus: 'refund_pending',
  })
  assert.deepEqual(options, { credentials: 'include', signal })
})

test('lee el comprobante privado como imagen y distingue una sesión vencida', async (context) => {
  const receiptId = 'dc4360b6-b801-497e-935d-6b8c7a792165'
  const request = context.mock.method(globalThis, 'fetch', async () =>
    new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } }),
  )

  const image = await fetchAdminReceipt(id, receiptId)
  assert.equal(image.type, 'image/png')
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), new Uint8Array([1, 2, 3]))
  assert.equal(request.mock.calls[0].arguments[0], `/api/admin/orders/${id}/receipts/${receiptId}`)
  assert.equal(request.mock.calls[0].arguments[1].credentials, 'include')

  request.mock.mockImplementation(async () => Response.json({ error: { message: 'Sesión requerida.' } }, { status: 401 }))
  await assert.rejects(fetchAdminReceipt(id, receiptId), { status: 401, message: 'Sesión requerida.' })
  await assert.rejects(fetchAdminOrders({ view: 'active', limit: 20, offset: 0 }), { status: 401, message: 'Sesión requerida.' })
})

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
    assert.equal(url, `/api/admin/orders/${id}/${resource}`)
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
