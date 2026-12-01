import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isOutsideServiceHours, validateCheckout } from '../src/checkout.js'

const universities = [{ universityId: 'udi', name: 'UDI' }]
const productId = '8507c03c-a41e-4451-b32a-21821d56b728'
const cart = new Map([[productId, 2]])
const now = Date.parse('2026-12-04T10:00:00-04:00')
const draft = {
  name: '  Ejemplo  ',
  phone: '70000000',
  universityId: 'udi',
  deliveryReference: ' Puerta principal ',
  notes: ' Sin picante ',
  requestedFor: '2026-12-04T11:00',
}

function validate(changes, items = cart) {
  return validateCheckout({ ...draft, ...changes }, universities, items, now)
}

test('acepta las 11:00 de La Paz y prepara el pedido con segundos y desfase', () => {
  assert.deepEqual(validate(), {
    errors: {},
    order: {
      customer: { name: 'Ejemplo', phone: '70000000' },
      universityId: 'udi',
      deliveryReference: 'Puerta principal',
      notes: 'Sin picante',
      requestedFor: '2026-12-04T11:00:00-04:00',
      items: [{ productId, quantity: 2 }],
    },
  })
})

test('acepta las 21:59 y omite las notas en blanco', () => {
  const { order } = validate({ requestedFor: '2026-12-04T21:59', notes: ' ' })
  assert.equal(order.requestedFor, '2026-12-04T21:59:00-04:00')
  assert.equal('notes' in order, false)
})

test('rechaza universidades desconocidas y destinos que no ofrece el catálogo', () => {
  for (const universityId of ['inexistente', 'univalle', '']) {
    assert.deepEqual(validate({ universityId }), {
      errors: { universityId: 'Elige una universidad de la lista.' },
      order: null,
    })
  }
})

test('rechaza una fecha pasada y la hora actual exacta', () => {
  const error = { errors: { requestedFor: 'Elige una fecha y hora futuras.' }, order: null }
  assert.deepEqual(validate({ requestedFor: '2026-12-03T12:00' }), error)
  assert.deepEqual(validate({ requestedFor: '1800-01-01T12:00' }), error)
  assert.deepEqual(validateCheckout(draft, universities, cart, Date.parse('2026-12-04T15:00:00Z')), error)
})

test('rechaza antes de las 11:00 y desde las 22:00 en fechas futuras', () => {
  for (const requestedFor of ['2026-12-04T10:59', '2026-12-04T22:00']) {
    const { order, errors } = validate({ requestedFor })
    assert.equal(order, null)
    assert.match(errors.requestedFor, /11:00 inclusive y las 22:00 exclusive/)
  }
})

test('rechaza un día inexistente y una hora sin fecha', () => {
  for (const requestedFor of ['2027-02-29T12:30', '12:00', '']) {
    const { order, errors } = validate({ requestedFor })
    assert.equal(order, null)
    assert.match(errors.requestedFor, /fecha y hora válidas/)
  }
})

test('valida contacto, referencia, notas y el carrito no vacío', () => {
  const { order, errors } = validate({
    name: ' ',
    phone: '7000000x',
    deliveryReference: 'x'.repeat(201),
    notes: 'x'.repeat(501),
  }, new Map())
  assert.equal(order, null)
  assert.deepEqual(Object.keys(errors), ['name', 'phone', 'deliveryReference', 'notes', 'items'])
})

test('el aviso de cierre depende de la hora en La Paz', () => {
  assert.equal(isOutsideServiceHours(Date.parse('2026-12-04T14:59:59Z')), true)
  assert.equal(isOutsideServiceHours(Date.parse('2026-12-04T15:00:00Z')), false)
  assert.equal(isOutsideServiceHours(Date.parse('2026-12-05T01:59:59Z')), false)
  assert.equal(isOutsideServiceHours(Date.parse('2026-12-05T02:00:00Z')), true)
})
