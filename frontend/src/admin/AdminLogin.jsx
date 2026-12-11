import { useEffect, useRef, useState } from 'react'
import { loginAdmin } from '../services/admin.js'
import './admin-console.css'

export default function AdminLogin({ title, notice, onLogin }) {
  const heading = useRef(null)
  const request = useRef(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    heading.current.focus()
    return () => request.current?.abort()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError(null)
    try {
      await loginAdmin(fields.get('username'), fields.get('password'), controller.signal)
      if (!controller.signal.aborted) onLogin()
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) {
        form.elements.password.value = ''
        setPending(false)
      }
    }
  }

  return (
    <main className="admin-theme admin-login">
      <section className="admin-surface admin-login-card" aria-labelledby="admin-login-title">
        <header className="admin-surface-heading">
          <p className="admin-console-brand"><strong>Pachamole</strong><span>Consola operativa</span></p>
          <h1 ref={heading} id="admin-login-title" tabIndex={-1}>{title}</h1>
        </header>
        <form className="admin-form" onSubmit={submit}>
          <p role="status">{notice}</p>
          <div className="admin-field">
            <label htmlFor="admin-username">Usuario</label>
            <input id="admin-username" name="username" autoComplete="username" required />
          </div>
          <div className="admin-field">
            <label htmlFor="admin-password">Contraseña</label>
            <input id="admin-password" name="password" type="password" autoComplete="current-password" required />
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="admin-console-actions">
            <button className="admin-primary" type="submit" disabled={pending}>{pending ? 'Iniciando sesión…' : 'Iniciar sesión'}</button>
          </div>
        </form>
      </section>
    </main>
  )
}
