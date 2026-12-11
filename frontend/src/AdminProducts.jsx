import { useCallback, useEffect, useRef, useState } from 'react'
import AdminConsole from './admin/AdminConsole.jsx'
import AdminLogin from './admin/AdminLogin.jsx'
import { formatPrice } from './cart.js'
import { MENU_HASH } from './public-navigation.js'
import { fetchAdminProducts, logoutAdmin, saveAdminProduct } from './services/admin.js'
import { productPhotoUrl } from './services/products.js'

const pageSize = 20
const loginRequired = 'Inicia sesión para gestionar el catálogo.'

function ProductEditor({ product, categories, onCancel, onSaved, onSessionEnd }) {
  const heading = useRef(null)
  const request = useRef(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)
  const image = productPhotoUrl(product.imageUrl)

  useEffect(() => {
    heading.current.focus()
    return () => request.current?.abort()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    const fields = new FormData(event.currentTarget)
    const selectedFile = fields.get('photo')
    const photo = selectedFile.name ? selectedFile : null
    const data = {
      name: fields.get('name').trim(),
      categorySlug: fields.get('categorySlug'),
      priceMinor: Math.round(Number(fields.get('price')) * 100),
      active: fields.has('active'),
      available: fields.has('available'),
      description: fields.get('description').trim() || null,
      imageAlt: fields.get('imageAlt').trim() || null,
    }
    const changes = product.productId
      ? Object.fromEntries(Object.entries(data).filter(([field, value]) => value !== product[field]))
      : data
    if (!photo && !Object.keys(changes).length) {
      setError('Cambia un campo o elige una foto para guardar.')
      return
    }
    if (photo?.size > 2 * 1024 * 1024) {
      setError('La foto supera los 2 MiB.')
      return
    }

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError(null)
    try {
      if (product.productId) changes.productId = product.productId
      await saveAdminProduct(changes, photo, controller.signal)
      if (!controller.signal.aborted) onSaved(data.name)
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setError(cause.details?.map(({ message }) => message).join(' ') || cause.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return (
    <section className="admin-surface admin-editor admin-resource-editor" aria-labelledby="product-editor-title">
      <header className="admin-surface-heading">
        <h2 id="product-editor-title" ref={heading} tabIndex={-1}>
          {product.productId ? `Editar ${product.name}` : 'Nuevo producto'}
        </h2>
      </header>
      <form className="admin-form" onSubmit={submit}>
        <div className="admin-field">
          <label htmlFor="catalog-name">Nombre</label>
          <input id="catalog-name" name="name" defaultValue={product.name} maxLength={100} required />
        </div>
        <div className="admin-field">
          <label htmlFor="catalog-category">Categoría</label>
          <select id="catalog-category" name="categorySlug" defaultValue={product.categorySlug ?? ''} required>
            <option value="">Elige una categoría</option>
            {categories.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          </select>
        </div>
        <div className="admin-field">
          <label htmlFor="catalog-price">Precio en bolivianos</label>
          <input
            id="catalog-price"
            name="price"
            type="number"
            min="0"
            max="21474836.47"
            step="0.01"
            defaultValue={product.priceMinor === undefined ? '' : product.priceMinor / 100}
            required
          />
        </div>
        <div className="admin-field">
          <label htmlFor="catalog-description">Descripción</label>
          <textarea id="catalog-description" name="description" defaultValue={product.description ?? ''} maxLength={500} rows={3} />
        </div>
        {image && <img src={image} alt={product.imageAlt || product.name} className="admin-resource-image" loading="lazy" />}
        <div className="admin-field">
          <label htmlFor="catalog-photo">Foto</label>
          <input id="catalog-photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="photo-help" />
          <small id="photo-help">JPG, PNG o WebP de hasta 2 MiB.</small>
        </div>
        <div className="admin-field">
          <label htmlFor="catalog-image-alt">Texto alternativo de la foto</label>
          <input id="catalog-image-alt" name="imageAlt" defaultValue={product.imageAlt ?? ''} maxLength={200} />
        </div>
        <div className="admin-console-actions">
          <label><input name="active" type="checkbox" defaultChecked={product.active ?? true} /> Mostrar en el menú</label>
          <label><input name="available" type="checkbox" defaultChecked={product.available ?? true} /> Disponible</label>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="admin-console-actions">
          <button type="submit" className="admin-primary" disabled={pending}>{pending ? 'Guardando…' : 'Guardar producto'}</button>
          <button type="button" disabled={pending} onClick={onCancel}>Cancelar edición</button>
        </div>
      </form>
    </section>
  )
}

function ProductsPanel({ onSessionEnd }) {
  const [query, setQuery] = useState({ offset: 0 })
  const [result, setResult] = useState(null)
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState(null)
  const [logout, setLogout] = useState(null)
  const logoutRequest = useRef(null)
  const current = result?.query === query ? result : null
  const page = current?.page

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fetchAdminProducts(pageSize, query.offset, signal).then((page) => {
      if (!signal.aborted) setResult({ query, page })
    }).catch((cause) => {
      if (signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setResult({ query, error: cause.message })
    })
    return () => controller.abort()
  }, [query, onSessionEnd])

  useEffect(() => () => logoutRequest.current?.abort(), [])

  async function endSession() {
    if (logoutRequest.current) return
    const controller = new AbortController()
    logoutRequest.current = controller
    setLogout({ pending: true })
    try {
      await logoutAdmin(controller.signal)
      if (!controller.signal.aborted) onSessionEnd()
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setLogout({ error: cause.message })
    } finally {
      logoutRequest.current = null
    }
  }

  function saved(name) {
    setNotice(`Producto guardado: ${name}`)
    setEditor(null)
    setQuery({ ...query })
  }

  return (
    <AdminConsole section="products" logout={logout} onLogout={endSession}
      actions={<a className="admin-button" href={MENU_HASH} target="_blank" rel="noopener">Ver menú en otra pestaña</a>}>
      {notice && <p className="admin-resource-message" role="status">{notice}</p>}
      {!current && <p className="admin-resource-message" role="status">Consultando productos…</p>}
      {current?.error && (
        <div className="admin-resource-message">
          <p role="alert">{current.error}</p>
          <button type="button" onClick={() => setQuery({ ...query })}>Reintentar</button>
        </div>
      )}
      {page && (
        <>
          {editor ? (
            <ProductEditor
              key={editor.productId ?? 'new'}
              product={editor}
              categories={page.categories}
              onCancel={() => setEditor(null)}
              onSaved={saved}
              onSessionEnd={onSessionEnd}
            />
          ) : (
            <div className="admin-console-actions admin-resource-toolbar">
              <button type="button" className="admin-primary" disabled={!page.categories.length} onClick={() => setEditor({})}>Nuevo producto</button>
              {!page.categories.length && <p>Carga el catálogo inicial para habilitar las categorías.</p>}
            </div>
          )}
          {page.products.length === 0 ? (
            <p className="admin-resource-message" role="status">Todavía no hay productos.</p>
          ) : (
            <ul className="admin-resource-list" role="list">
              {page.products.map((product) => (
                <li className="admin-resource-row" key={product.productId}>
                  <div className="admin-resource-data">
                    <h2>{product.name}</h2>
                    <strong className="admin-resource-price">{formatPrice(product.priceMinor)}</strong>
                    <span className="admin-badge" data-tone={product.active ? (product.available ? 'success' : 'warning') : undefined}>
                      {product.active ? (product.available ? 'Disponible' : 'Agotado') : 'Oculto del menú'}
                    </span>
                  </div>
                  <button type="button" disabled={Boolean(editor)} onClick={() => setEditor(product)}>
                    Editar {product.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {(query.offset > 0 || page.nextOffset !== null) && (
            <nav className="admin-pagination" aria-label="Paginación de productos">
              <button type="button" disabled={Boolean(editor) || query.offset === 0}
                onClick={() => setQuery({ offset: query.offset - pageSize })}>Anterior</button>
              <span>Página {query.offset / pageSize + 1}</span>
              <button type="button" disabled={Boolean(editor) || page.nextOffset === null}
                onClick={() => setQuery({ offset: page.nextOffset })}>Siguiente</button>
            </nav>
          )}
        </>
      )}
    </AdminConsole>
  )
}

export default function AdminProducts() {
  const [loginNotice, setLoginNotice] = useState(null)
  const onSessionEnd = useCallback(() => setLoginNotice(loginRequired), [])

  if (loginNotice) {
    return <AdminLogin title="Administración de productos" notice={loginNotice} onLogin={() => setLoginNotice(null)} />
  }

  return <ProductsPanel onSessionEnd={onSessionEnd} />
}
