import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boliviaDate, closedDayMessage, emptyCheckoutDraft, formatBoliviaDateTime, unavailableSlotMessage, validateCheckout } from '../src/checkout.js'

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
  deliveryDate: '2026-12-05',
  requestedFor: '2026-12-05T11:00:00-04:00',
}
const slots = [draft.requestedFor, '2026-12-05T18:30:00-04:00']

function validate(changes, items = cart, available = slots) {
  return validateCheckout({ ...draft, ...changes }, universities, { isOpenDay: true, slots: available }, items, now)
}

test('muestra el horario solicitado en Bolivia aunque el dato venga en UTC', () => {
  const localTime = formatBoliviaDateTime('2026-12-05T01:30:00Z')
  assert.equal(localTime, formatBoliviaDateTime('2026-12-04T21:30:00-04:00'))
  assert.match(localTime, /4 de diciembre de 2026.*21:30/)
})

test('deja el horario sin valor si falta la fecha solicitada o es inválida', () => {
  assert.equal(formatBoliviaDateTime(undefined), null)
  assert.equal(formatBoliviaDateTime('fecha inválida'), null)
})

test('prepara el pedido con la franja exacta de Express y la cantidad del carrito', () => {
  assert.deepEqual(validate(), {
    errors: {},
    order: {
      customer: { name: 'Ejemplo', phone: '70000000' },
      universityId: 'udi',
      deliveryReference: 'Puerta principal',
      notes: 'Sin picante',
      requestedFor: '2026-12-05T11:00:00-04:00',
      items: [{ productId, quantity: 2 }],
    },
  })
})

test('acepta otra franja ofrecida y omite las notas en blanco', () => {
  const { order } = validate({ requestedFor: slots[1], notes: ' ' })
  assert.equal(order.requestedFor, slots[1])
  assert.equal('notes' in order, false)
})

test('un borrador vacío con productos devuelve errores en cada campo obligatorio y ningún pedido', () => {
  const result = validateCheckout(emptyCheckoutDraft, universities, null, cart, now)
  assert.equal(result.order, null)
  assert.deepEqual(Object.keys(result.errors), ['name', 'phone', 'universityId', 'deliveryReference', 'deliveryDate'])
})

test('rechaza universidades desconocidas y destinos que no ofrece el catálogo', () => {
  for (const universityId of ['inexistente', 'univalle', '']) {
    assert.deepEqual(validate({ universityId }), {
      errors: { universityId: 'Elige una universidad de la lista.' },
      order: null,
    })
  }
})

test('rechaza fechas pasadas, inexistentes o vacías', () => {
  for (const deliveryDate of ['2026-12-03', '2027-02-29', '']) {
    assert.deepEqual(validate({ deliveryDate }), {
      errors: { deliveryDate: 'Elige la fecha de hoy o una fecha futura.' },
      order: null,
    })
  }
})

test('impide avanzar sin selección o cuando Express ya no ofrece la franja', () => {
  assert.deepEqual(validate({ requestedFor: '' }), {
    errors: { requestedFor: 'Elige un horario disponible.' },
    order: null,
  })
  assert.deepEqual(validate({}, cart, [slots[1]]), {
    errors: { requestedFor: unavailableSlotMessage },
    order: null,
  })
  assert.deepEqual(validate({}, cart, []), {
    errors: { requestedFor: unavailableSlotMessage },
    order: null,
  })
})

test('rechaza una franja de otro día o que ya empezó', () => {
  const invalid = { errors: { requestedFor: unavailableSlotMessage }, order: null }
  const otherDay = '2026-12-06T11:00:00-04:00'
  assert.deepEqual(validate({ requestedFor: otherDay }, cart, [otherDay]), invalid)
  assert.deepEqual(validateCheckout(draft, universities, { isOpenDay: true, slots }, cart, Date.parse(draft.requestedFor)), invalid)
})

test('informa el cierre e impide revisar o reutilizar un horario de un día laborable', () => {
  const weekday = { ...draft, deliveryDate: '2026-12-07', requestedFor: '2026-12-07T11:00:00-04:00' }
  const availability = { isOpenDay: false, slots: [] }
  const expected = { errors: { requestedFor: closedDayMessage }, order: null }
  assert.deepEqual(validateCheckout(weekday, universities, availability, cart, now), expected)
  assert.deepEqual(validateCheckout({ ...weekday, requestedFor: '' }, universities, availability, cart, now), expected)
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

test('la fecha mínima cambia a medianoche en Bolivia', () => {
  assert.equal(boliviaDate(Date.parse('2026-12-05T03:59:59Z')), '2026-12-04')
  assert.equal(boliviaDate(Date.parse('2026-12-05T04:00:00Z')), '2026-12-05')
})
