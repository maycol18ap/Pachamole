export const emptyCheckoutDraft = {
  name: '',
  phone: '',
  universityId: '',
  deliveryReference: '',
  notes: '',
  deliveryDate: '',
  requestedFor: '',
}

const laPazCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/La_Paz',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const laPazDateTime = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  dateStyle: 'long',
  timeStyle: 'short',
  hourCycle: 'h23',
})

export function formatBoliviaDateTime(value) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? laPazDateTime.format(timestamp) : null
}

export function boliviaDate(now = Date.now()) {
  return laPazCalendar.format(now)
}

export function isDeliveryDate(value, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < today) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export const unavailableSlotMessage = 'El horario elegido ya no está disponible. Elige otro.'
export const closedDayMessage = 'Atendemos los fines de semana. Elige otra fecha.'

export function validateCheckout(draft, universities, availability, cart, now = Date.now()) {
  const errors = {}
  const name = draft.name.trim()
  const phone = draft.phone
  const deliveryReference = draft.deliveryReference.trim()
  const notes = draft.notes.trim()
  const { universityId, deliveryDate, requestedFor } = draft

  if (!name || name.length > 100) errors.name = 'Escribe un nombre de hasta 100 caracteres.'
  if (phone.length !== 8 || /\D/.test(phone)) errors.phone = 'Escribe un teléfono de ocho dígitos.'
  if (!universities.some((university) => university.universityId === universityId)) {
    errors.universityId = 'Elige una universidad de la lista.'
  }
  if (!deliveryReference || deliveryReference.length > 200) {
    errors.deliveryReference = 'Escribe una referencia de hasta 200 caracteres.'
  }
  if (notes.length > 500) errors.notes = 'Usa hasta 500 caracteres.'
  if (!isDeliveryDate(deliveryDate, boliviaDate(now))) {
    errors.deliveryDate = 'Elige la fecha de hoy o una fecha futura.'
  } else if (availability?.isOpenDay === false) {
    errors.requestedFor = closedDayMessage
  } else if (!requestedFor) {
    errors.requestedFor = 'Elige un horario disponible.'
  } else if (!requestedFor.startsWith(`${deliveryDate}T`) || !(Date.parse(requestedFor) > now) || !availability?.slots?.includes(requestedFor)) {
    errors.requestedFor = unavailableSlotMessage
  }
  if (cart.size === 0) errors.items = 'Agrega al menos un producto al carrito.'

  if (Object.keys(errors).length > 0) return { errors, order: null }

  return {
    errors,
    order: {
      customer: { name, phone },
      universityId,
      deliveryReference,
      ...(notes && { notes }),
      requestedFor,
      items: Array.from(cart, ([productId, quantity]) => ({ productId, quantity })),
    },
  }
}
