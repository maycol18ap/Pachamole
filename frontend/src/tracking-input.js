import { TRACKING_PREFIX } from './public-navigation.js'

// El último carácter de 32 bytes en base64url tiene dos bits de relleno en cero.
const tokenPattern = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/
const invalidLink = 'Ingresa un enlace de seguimiento válido de Pachamole.'

export function resolveTrackingInput(input, { origin, pathname }) {
  const value = input.trim()
  if (!value) return { error: 'Ingresa tu código o enlace privado de seguimiento.' }
  if (tokenPattern.test(value)) return { hash: TRACKING_PREFIX + value }
  if (/^PM-/i.test(value)) {
    return { error: 'Ingresaste el número público de tu pedido. Usa el código privado o el enlace de seguimiento.' }
  }
  if (!/^(?:[a-z][a-z\d+.-]*:|www\.|[\\/#])/i.test(value)) {
    return { error: 'El código de seguimiento tiene un formato incorrecto. Revisa el código o pega el enlace privado.' }
  }

  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return { error: invalidLink }
  let url
  try {
    url = new URL(value)
  } catch {
    return { error: invalidLink }
  }

  if (url.origin !== origin) return { error: 'Usa un enlace de seguimiento de este sitio de Pachamole.' }
  if (url.username || url.password || url.pathname !== pathname || !url.hash.startsWith(TRACKING_PREFIX)) {
    return { error: invalidLink }
  }
  const token = url.hash.slice(TRACKING_PREFIX.length)
  return tokenPattern.test(token) ? { hash: TRACKING_PREFIX + token } : { error: invalidLink }
}
