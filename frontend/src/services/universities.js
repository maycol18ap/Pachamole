import { fetchApiJson } from './api.js'

const fallbackMessage = 'No se pudieron cargar las universidades. Intenta de nuevo.'
const allowedIds = new Set(['udi', 'univalle', 'ucebol'])

export async function fetchUniversities(signal) {
  const body = await fetchApiJson('/api/universities', signal, fallbackMessage)
  const universities = body?.universities

  if (!Array.isArray(universities) || !universities.every((university) =>
    allowedIds.has(university?.universityId) && typeof university.name === 'string' && university.name.trim()
  ) || new Set(universities.map(({ universityId }) => universityId)).size !== universities.length) {
    throw new Error(fallbackMessage)
  }

  return universities
}
