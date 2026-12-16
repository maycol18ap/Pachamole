import { apiBaseUrl } from '../services/api.js'

export const ordersRefreshInterval = 5000

export function watchAdminOrderUpdates(refresh, onSessionEnd) {
  let stream
  let fallback

  function stopFallback() {
    window.clearInterval(fallback)
    fallback = undefined
  }

  function startFallback() {
    if (fallback !== undefined) return
    fallback = window.setInterval(() => {
      if (document.hidden) return
      refresh()
      if (stream && stream.readyState === EventSource.CLOSED) connect()
    }, ordersRefreshInterval)
  }

  function connect() {
    stream?.close()
    stream = new EventSource(`${apiBaseUrl}/api/admin/orders/events`, { withCredentials: true })
    stream.onopen = () => {
      stopFallback()
      refresh()
    }
    stream.onerror = startFallback
    stream.addEventListener('orders-changed', refresh)
    stream.addEventListener('session-ended', () => {
      stream.close()
      stopFallback()
      onSessionEnd()
    })
  }

  function onVisible() {
    if (!document.hidden) refresh()
  }

  startFallback()
  if (typeof EventSource !== 'undefined') connect()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    stream?.close()
    stopFallback()
    document.removeEventListener('visibilitychange', onVisible)
  }
}
