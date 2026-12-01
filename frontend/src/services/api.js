const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '')

export async function fetchApiJson(path, signal, fallbackMessage) {
  let response
  let body

  try {
    response = await fetch(apiBaseUrl + path, {
      headers: { Accept: 'application/json' },
      signal,
    })
    body = await response.json()
  } catch {
    throw new Error(fallbackMessage)
  }

  if (!response.ok) {
    const message = body?.error?.message
    throw new Error(typeof message === 'string' && message.trim() ? message : fallbackMessage)
  }

  return body
}
