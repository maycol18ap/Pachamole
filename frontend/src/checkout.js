export const emptyCheckoutDraft = {
  name: '',
  phone: '',
  universityId: '',
  deliveryReference: '',
  notes: '',
  requestedFor: '',
}

const laPazClock = new Intl.DateTimeFormat('en', {
  timeZone: 'America/La_Paz',
  hour: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'longOffset',
})

function clockPart(date, type) {
  return laPazClock.formatToParts(date).find((part) => part.type === type).value
}

function isOutsideHours(hour) {
  return hour < 11 || hour >= 22
}

export function isOutsideServiceHours(now) {
  return isOutsideHours(Number(clockPart(now, 'hour')))
}

function validateRequestedFor(value, now) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return { error: 'Indica una fecha y hora válidas.' }
  }

  const calendarDate = new Date(`${value}:00Z`)
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 16) !== value) {
    return { error: 'Indica una fecha y hora válidas.' }
  }

  const offset = clockPart(calendarDate, 'timeZoneName').replace('GMT', '')
  const requestedFor = `${value}:00${offset}`
  const requestedAt = Date.parse(requestedFor)
  if (!Number.isFinite(requestedAt) || requestedAt <= now) {
    return { error: 'Elige una fecha y hora futuras.' }
  }
  if (isOutsideHours(Number(value.slice(11, 13)))) {
    return { error: 'La hora debe estar entre las 11:00 inclusive y las 22:00 exclusive (hora de Bolivia).' }
  }
  return { requestedFor }
}

export function validateCheckout(draft, universities, cart, now = Date.now()) {
  const errors = {}
  const name = draft.name.trim()
  const phone = draft.phone
  const deliveryReference = draft.deliveryReference.trim()
  const notes = draft.notes.trim()
  const universityId = draft.universityId
  const schedule = validateRequestedFor(draft.requestedFor, now)

  if (!name || name.length > 100) errors.name = 'Escribe un nombre de hasta 100 caracteres.'
  if (phone.length !== 8 || /\D/.test(phone)) errors.phone = 'Escribe un teléfono de ocho dígitos.'
  if (!universities.some((university) => university.universityId === universityId)) {
    errors.universityId = 'Elige una universidad de la lista.'
  }
  if (!deliveryReference || deliveryReference.length > 200) {
    errors.deliveryReference = 'Escribe una referencia de hasta 200 caracteres.'
  }
  if (notes.length > 500) errors.notes = 'Usa hasta 500 caracteres.'
  if (schedule.error) errors.requestedFor = schedule.error
  if (cart.size === 0) errors.items = 'Agrega al menos un producto al carrito.'

  if (Object.keys(errors).length > 0) return { errors, order: null }

  return {
    errors,
    order: {
      customer: { name, phone },
      universityId,
      deliveryReference,
      ...(notes && { notes }),
      requestedFor: schedule.requestedFor,
      items: Array.from(cart, ([productId, quantity]) => ({ productId, quantity })),
    },
  }
}
