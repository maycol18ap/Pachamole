import { useEffect, useRef } from 'react'
import './admin-console.css'

const sections = [
  { id: 'orders', title: 'Cola de pedidos', href: '#/admin/pedidos' },
  { id: 'products', title: 'Productos', href: '#/admin/productos' },
  { id: 'banners', title: 'Publicidad de Inicio', href: '#/admin/publicidad' },
]

function Navigation({ section, onNavigate }) {
  return (
    <nav aria-label="Navegación administrativa" className="admin-console-nav">
      {sections.map(({ id, title, href }) => (
        <a key={id} href={href} aria-current={section === id ? 'page' : undefined} onClick={onNavigate}>{title}</a>
      ))}
    </nav>
  )
}

function Brand() {
  return <div className="admin-console-brand"><strong>Pachamole</strong><span>Consola operativa</span></div>
}

function Sidebar({ section, mobileMenu }) {
  return (
    <>
      <aside className="admin-console-sidebar">
        <Brand />
        <Navigation section={section} />
      </aside>
      <dialog
        ref={mobileMenu}
        className="admin-console-drawer"
        aria-label="Menú administrativo"
        onClick={(event) => {
          if (event.target === event.currentTarget) mobileMenu.current.close()
        }}
      >
        <div className="admin-console-drawer-panel">
          <div className="admin-console-drawer-head">
            <Brand />
            <button type="button" autoFocus onClick={() => mobileMenu.current.close()}>Cerrar menú</button>
          </div>
          <Navigation section={section} onNavigate={() => mobileMenu.current.close()} />
        </div>
      </dialog>
    </>
  )
}

export default function AdminConsole({ section, actions, filters, logout, onLogout, disabled, children }) {
  const mobileMenu = useRef(null)
  const heading = useRef(null)
  const title = sections.find(({ id }) => id === section).title

  useEffect(() => {
    heading.current.focus({ preventScroll: true })
    const desktop = window.matchMedia('(min-width: 64rem)')
    const closeOnDesktop = (event) => {
      if (event.matches) mobileMenu.current.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  return (
    <div className="admin-theme admin-console">
      <Sidebar section={section} mobileMenu={mobileMenu} />
      <main className="admin-console-main">
        <header className="admin-console-topbar">
          <div className="admin-console-heading">
            <div className="admin-console-title">
              <button
                type="button"
                className="admin-console-menu-button"
                aria-haspopup="dialog"
                onClick={() => mobileMenu.current.showModal()}
              >
                Menú
              </button>
              <h1 ref={heading} tabIndex={-1}>{title}</h1>
            </div>
            <div className="admin-console-actions">
              {actions}
              <button type="button" disabled={disabled || logout?.pending} onClick={onLogout}>
                {logout?.pending ? 'Cerrando sesión…' : 'Cerrar sesión'}
              </button>
            </div>
          </div>
          {logout?.error && <p className="admin-console-logout-error" role="alert">{logout.error}</p>}
          {filters}
        </header>
        <div className="admin-console-content">{children}</div>
      </main>
    </div>
  )
}
