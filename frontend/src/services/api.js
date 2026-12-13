const defaultApiBaseUrl = import.meta.env?.DEV ? 'http://localhost:3000' : ''
export const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || defaultApiBaseUrl).replace(/\/+$/, '')

export function publicErrorMessage(body, fallbackMessage) {
  const message = body?.error?.message
  return typeof message === 'string' && message.trim() ? message : fallbackMessage
}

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
    const error = new Error(publicErrorMessage(body, fallbackMessage))
    error.status = response.status
    throw error
  }

  return body
}
