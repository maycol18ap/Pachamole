import { useEffect, useRef, useState } from 'react'
import { fetchAdminExamNotice, saveAdminExamNotice } from '../services/admin.js'

export default function AdminExamNotice({ onSessionEnd }) {
  const [visible, setVisible] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [pending, setPending] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const request = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetchAdminExamNotice(signal)
      .then((value) => {
        if (!signal.aborted) setVisible(value)
      })
      .catch((error) => {
        if (signal.aborted) return
        if (error.status === 401) onSessionEnd()
        else setFeedback({ error: error.message })
      })
    return () => controller.abort()
  }, [attempt, onSessionEnd])

  useEffect(() => () => request.current?.abort(), [])

  async function changeVisibility(event) {
    if (request.current) return
    const nextVisible = event.currentTarget.checked
    const controller = new AbortController()
    request.current = controller
    setFeedback(null)
    setPending(true)
    try {
      const saved = await saveAdminExamNotice(nextVisible, controller.signal)
      if (controller.signal.aborted) return
      setVisible(saved)
      setFeedback({ message: saved ? 'Aviso visible en Inicio.' : 'Aviso oculto en Inicio.' })
    } catch (error) {
      if (controller.signal.aborted) return
      if (error.status === 401) onSessionEnd()
      else setFeedback({ error: error.message })
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return (
    <div className="admin-resource-message admin-exam-notice">
      <label className="admin-exam-notice-toggle">
        <input
          type="checkbox"
          role="switch"
          checked={visible === true}
          disabled={visible === null || pending}
          onChange={changeVisibility}
        />
        Mostrar aviso de exámenes
      </label>
      <div role="status">
        {pending ? 'Guardando…' : feedback?.message ?? (visible === null && !feedback ? 'Consultando aviso…' : '')}
      </div>
      {feedback?.error && <p role="alert">{feedback.error}</p>}
      {visible === null && feedback?.error && (
        <button type="button" onClick={() => { setFeedback(null); setAttempt((value) => value + 1) }}>
          Reintentar
        </button>
      )}
    </div>
  )
}
