import { fetchApiJson } from './api.js'

const fallbackMessage = 'No se pudieron consultar los horarios. Intenta de nuevo.'
const timeWithOffset = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d[+-]\d{2}:\d{2}$/

export async function fetchSlots(date, signal) {
  const params = new URLSearchParams({ date })
  const body = await fetchApiJson(`/api/slots?${params}`, signal, fallbackMessage)
  const slots = body?.slots
  if (body?.date !== date || body?.timeZone !== 'America/La_Paz' || !Array.isArray(slots)) {
    throw new Error(fallbackMessage)
  }

  const times = slots.map((slot) => slot?.requestedFor)
  if (times.some((time) => typeof time !== 'string' || !time.startsWith(`${date}T`)
    || !timeWithOffset.test(time.slice(11)) || !Number.isFinite(Date.parse(time)))
    || new Set(times).size !== times.length) {
    throw new Error(fallbackMessage)
  }
  return times
}
