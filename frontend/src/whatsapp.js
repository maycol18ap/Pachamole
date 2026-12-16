const activeOrderStatuses = new Set(['pending', 'scheduled', 'preparing', 'ready', 'on_the_way'])

const kitchenPhonePattern = /^[1-9][0-9]{7,14}$/

function chatUrl(number, message) {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}

export function deliveryWhatsAppUrl(number) {
  if (typeof number !== 'string' || !kitchenPhonePattern.test(number)) return null
  return chatUrl(number, '¡Hola, cocina de Pachamole! Quisiera consultar por las entregas.')
}

export function trackingWhatsAppUrl(number, publicId) {
  if (typeof number !== 'string' || !kitchenPhonePattern.test(number)) return null
  return chatUrl(number, `¡Hola, cocina de Pachamole! Mi ID de pedido es ${publicId}. Quisiera consultar por mi pedido`)
}

export function adminWhatsAppUrl({ orderStatus, customer, publicId }) {
  if (!activeOrderStatuses.has(orderStatus) || typeof customer?.phone !== 'string') return null
  const phone = /^(?:\+?591)?([0-9]{8})$/.exec(customer.phone)
  if (!phone) return null

  return chatUrl(`591${phone[1]}`, `¡Hola! Somos Pachamole. Tenemos tu pedido ${publicId}. En unos momentos coordinamos la entrega`)
}
