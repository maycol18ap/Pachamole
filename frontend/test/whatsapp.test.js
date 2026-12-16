import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adminWhatsAppUrl, deliveryWhatsAppUrl, trackingWhatsAppUrl } from '../src/whatsapp.js'

const publicId = 'PM-DEMO-001'
const order = {
  publicId,
  orderStatus: 'ready',
  customer: { phone: '70000000', name: 'Cliente ficticio' },
  trackingToken: 'enlace-privado-ficticio',
  foodTotalMinor: 2800,
  delivery: { method: 'walking' },
}

test('Entregas abre una consulta general solo con un número de cocina válido', () => {
  const url = new URL(deliveryWhatsAppUrl('59170000001'))
  assert.equal(url.origin, 'https://wa.me')
  assert.equal(url.pathname, '/59170000001')
  assert.deepEqual([...url.searchParams], [
    ['text', '¡Hola, cocina de Pachamole! Quisiera consultar por las entregas.'],
  ])
  for (const number of [undefined, '', '+59170000001', '700-00000']) {
    assert.equal(deliveryWhatsAppUrl(number), null)
  }
})

test('Seguimiento abre el número seleccionado y precarga el mensaje a cocina con el ID', () => {
  const url = new URL(trackingWhatsAppUrl('59170000001', publicId))
  assert.equal(url.origin, 'https://wa.me')
  assert.equal(url.pathname, '/59170000001')
  assert.deepEqual([...url.searchParams], [
    ['text', '¡Hola, cocina de Pachamole! Mi ID de pedido es PM-DEMO-001. Quisiera consultar por mi pedido'],
  ])
  assert.equal(trackingWhatsAppUrl('', publicId), null)
  assert.equal(trackingWhatsAppUrl('+59170000001', publicId), null)
})

test('la cola abre el teléfono boliviano y usa el ID como único dato del mensaje', () => {
  for (const phone of ['70000000', '59170000000', '+59170000000']) {
    const url = new URL(adminWhatsAppUrl({ ...order, customer: { ...order.customer, phone } }))
    assert.equal(url.origin, 'https://wa.me')
    assert.equal(url.pathname, '/59170000000')
    assert.deepEqual([...url.searchParams], [
      ['text', '¡Hola! Somos Pachamole. Tenemos tu pedido PM-DEMO-001. En unos momentos coordinamos la entrega'],
    ])
  }
})

test('la cola omite el enlace para teléfonos inválidos y pedidos de historial', () => {
  for (const phone of [null, 70000000, '', '7000000', '700000000', '7000-0000', '+59070000000']) {
    assert.equal(adminWhatsAppUrl({ ...order, customer: { ...order.customer, phone } }), null)
  }
  for (const orderStatus of ['delivered', 'cancelled', 'unknown']) {
    assert.equal(adminWhatsAppUrl({ ...order, orderStatus }), null)
  }
})
