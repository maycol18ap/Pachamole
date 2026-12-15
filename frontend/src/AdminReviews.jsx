import { useCallback, useEffect, useRef, useState } from 'react'
import AdminConsole from './admin/AdminConsole.jsx'
import AdminLogin from './admin/AdminLogin.jsx'
import { fetchAdminReviews, logoutAdmin, moderateAdminReview } from './services/admin.js'

const pageSize = 20
const statusLabels = { pending: 'Pendientes', published: 'Publicadas', hidden: 'Ocultas' }

function ReviewsPanel({ onSessionEnd }) {
  const [query, setQuery] = useState({ status: 'pending', offset: 0 })
  const [result, setResult] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const request = useRef(null)
  const current = result?.query === query ? result : null
  const page = current?.page

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetchAdminReviews({ ...query, limit: pageSize }, signal).then((page) => {
      if (!signal.aborted) setResult({ query, page })
    }).catch((cause) => {
      if (signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setResult({ query, error: cause.message })
    })
    return () => controller.abort()
  }, [query, onSessionEnd])

  useEffect(() => () => request.current?.abort(), [])

  function changeQuery(next) {
    setNotice('')
    setError('')
    setQuery(next)
  }

  async function runAction(action) {
    if (request.current) return

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError('')
    setNotice('')
    try {
      await action(controller.signal)
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setError(cause.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  function moderate(orderId, status) {
    return runAction(async (signal) => {
      await moderateAdminReview(orderId, status, signal)
      if (signal.aborted) return
      const previousPage = page.reviews.length === 1 && query.offset > 0
      setQuery({ ...query, offset: previousPage ? query.offset - pageSize : query.offset })
      setNotice(status === 'published' ? 'Reseña aprobada.' : 'Reseña oculta.')
    })
  }

  function endSession() {
    return runAction(async (signal) => {
      await logoutAdmin(signal)
      if (!signal.aborted) onSessionEnd()
    })
  }

  return (
    <AdminConsole section="reviews" disabled={pending} onLogout={endSession}
      filters={(
        <div className="admin-pagination">
          <label htmlFor="admin-review-status">Estado de las reseñas</label>
          <select id="admin-review-status" value={query.status} disabled={pending}
            onChange={(event) => changeQuery({ status: event.target.value, offset: 0 })}>
            {Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select>
          <button type="button" disabled={pending} onClick={() => changeQuery({ ...query })}>Actualizar reseñas</button>
        </div>
      )}>
      <p className="admin-resource-message">Revisa la firma y el comentario antes de publicar. La firma puede ser un primer nombre o un alias. El comentario debe quedar libre de datos personales.</p>
      {!current && <p className="admin-resource-message" role="status">Consultando reseñas…</p>}
      {pending && <p className="admin-resource-message" role="status">Guardando cambios…</p>}
      {(error || current?.error) && <p className="admin-resource-message" role="alert">{error || current.error}</p>}
      {notice && <p className="admin-resource-message" role="status">{notice}</p>}
      {page?.reviews.length === 0 && <p className="admin-resource-message">No hay reseñas en este estado.</p>}
      {page?.reviews.length > 0 && (
        <ul className="admin-resource-list">
          {page.reviews.map(({ orderId, comment, rating, authorName }) => (
            <li key={orderId} className="admin-resource-row">
              <div className="admin-resource-data">
                <h2>{rating} de 5 estrellas</h2>
                <p>Firma pública: {authorName || 'Cliente de Pachamole'}</p>
                <p className="admin-review-comment">{comment}</p>
              </div>
              {query.status !== 'published' && (
                <button type="button" disabled={pending} onClick={() => moderate(orderId, 'published')}>Aprobar y publicar</button>
              )}
              {query.status !== 'hidden' && (
                <button type="button" disabled={pending} onClick={() => moderate(orderId, 'hidden')}>Ocultar</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {(query.offset > 0 || page?.nextOffset != null) && (
        <nav className="admin-pagination" aria-label="Paginación de reseñas">
          <button type="button" disabled={pending || query.offset === 0}
            onClick={() => changeQuery({ ...query, offset: query.offset - pageSize })}>Anterior</button>
          <span>Página {query.offset / pageSize + 1}</span>
          <button type="button" disabled={pending || page?.nextOffset == null}
            onClick={() => changeQuery({ ...query, offset: page.nextOffset })}>Siguiente</button>
        </nav>
      )}
    </AdminConsole>
  )
}

export default function AdminReviews() {
  const [loginRequired, setLoginRequired] = useState(false)
  const onSessionEnd = useCallback(() => setLoginRequired(true), [])
  if (loginRequired) {
    return <AdminLogin title="Reseñas" notice="Inicia sesión para moderar las reseñas." onLogin={() => setLoginRequired(false)} />
  }
  return <ReviewsPanel onSessionEnd={onSessionEnd} />
}
