import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminLogin } from './AdminOrders.jsx'
import { formatPrice } from './cart.js'
import { HOME_HASH } from './public-navigation.js'
import { fetchAdminHomeBanners, fetchAdminProducts, logoutAdmin, saveAdminHomeBanner } from './services/admin.js'
import { bannerImageUrl } from './services/home-banners.js'

const pageSize = 20
const loginRequired = 'Inicia sesión para gestionar la publicidad de Inicio.'

async function fetchProductChoices(signal) {
  const options = []
  let offset = 0
  while (offset !== null) {
    const page = await fetchAdminProducts(100, offset, signal)
    if (!Array.isArray(page?.products)
      || (page.nextOffset !== null && (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset))) {
      throw new Error('No pudimos consultar los productos.')
    }
    options.push(...page.products)
    offset = page.nextOffset
  }
  return options
}

function publicationStatus({ active, product, expectedPriceMinor }) {
  if (!active) return 'Desactivado'
  if (!product.active) return 'Oculto: producto fuera del menú'
  if (!product.available) return 'Oculto: producto agotado'
  if (expectedPriceMinor !== null && product.priceMinor !== expectedPriceMinor) return 'Oculto: el precio del arte no coincide'
  return 'Publicado'
}

function BannerEditor({ banner, products, onCancel, onSaved, onSessionEnd }) {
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
    const fields = new FormData(event.currentTarget)
    const selected = fields.get('image')
    const image = selected.name ? selected : null
    const price = fields.get('expectedPrice')
    const values = {
      productId: fields.get('productId'),
      imageAlt: fields.get('imageAlt').trim(),
      position: Number(fields.get('position')),
      active: fields.has('active'),
      expectedPriceMinor: price === '' ? null : Math.round(Number(price) * 100),
    }
    const changes = banner.bannerId
      ? Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== banner[field]))
      : values
    if (!image && !Object.keys(changes).length) {
      setError('Cambia un campo o elige una imagen.')
      return
    }
    if (image?.size > 2 * 1024 * 1024) {
      setError('La imagen supera los 2 MiB.')
      return
    }

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError(null)
    try {
      await saveAdminHomeBanner(banner.bannerId, changes, image, controller.signal)
      if (!controller.signal.aborted) onSaved()
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause.status === 401) onSessionEnd()
      else setError(cause.details?.map(({ message }) => message).join(' ') || cause.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  const savedImage = bannerImageUrl(banner.imageUrl, true)
  return (
    <section aria-labelledby="banner-editor-title">
      <h2 id="banner-editor-title" ref={heading} tabIndex={-1}>{banner.bannerId ? 'Editar anuncio' : 'Nuevo anuncio'}</h2>
      <form className="checkout-form" onSubmit={submit}>
        <div className="checkout-field">
          <label htmlFor="banner-product">Producto vinculado</label>
          <select id="banner-product" name="productId" defaultValue={banner.productId ?? ''} required>
            <option value="">Elige un producto</option>
            {products.map((product) => (
              <option key={product.productId} value={product.productId}>
                {product.name} · {formatPrice(product.priceMinor)}{!product.active ? ' · Fuera del menú' : !product.available ? ' · Agotado' : ''}
              </option>
            ))}
          </select>
          <small>Al pulsar el anuncio se abrirá la ficha de este producto.</small>
        </div>
        {savedImage && <img className="admin-banner-image" src={savedImage} alt={banner.imageAlt} />}
        <div className="checkout-field">
          <label htmlFor="banner-image">{savedImage ? 'Reemplazar imagen' : 'Imagen'}</label>
          <input id="banner-image" name="image" type="file" accept="image/jpeg,image/png,image/webp" required={!banner.bannerId} aria-describedby="banner-image-help" />
          <small id="banner-image-help">Recomendamos 1440 × 770 px en JPG, PNG o WebP, de hasta 2 MiB.</small>
        </div>
        <div className="checkout-field">
          <label htmlFor="banner-alt">Texto alternativo</label>
          <input id="banner-alt" name="imageAlt" defaultValue={banner.imageAlt} maxLength={200} required />
          <small>Describe la imagen y cualquier texto importante impreso en ella.</small>
        </div>
        <div className="checkout-field">
          <label htmlFor="banner-position">Posición en el carrusel</label>
          <input id="banner-position" name="position" type="number" min="1" max="2147483647" step="1" defaultValue={banner.position ?? 1} required />
          <small>Las posiciones más bajas salen primero.</small>
        </div>
        <div className="checkout-field">
          <label htmlFor="banner-price">Precio impreso en bolivianos (opcional)</label>
          <input id="banner-price" name="expectedPrice" type="number" min="0" max="21474836.47" step="0.01" defaultValue={banner.expectedPriceMinor == null ? '' : banner.expectedPriceMinor / 100} />
          <small>Si la imagen muestra un precio, el anuncio solo se verá mientras coincida con el del catálogo.</small>
        </div>
        <label><input name="active" type="checkbox" defaultChecked={banner.active ?? false} /> Habilitar anuncio</label>
        {error && <p role="alert">{error}</p>}
        <div className="checkout-actions">
          <button type="submit" disabled={pending}>{pending ? 'Guardando…' : 'Guardar anuncio'}</button>
          <button type="button" disabled={pending} onClick={onCancel}>Cancelar edición</button>
        </div>
      </form>
    </section>
  )
}

function BannersPanel({ onSessionEnd }) {
  const [query, setQuery] = useState({ offset: 0 })
  const [result, setResult] = useState(null)
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState('')
  const [logout, setLogout] = useState(null)
  const logoutRequest = useRef(null)
  const current = result?.query === query ? result : null
  const page = current?.page

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    Promise.all([fetchAdminHomeBanners(pageSize, query.offset, signal), fetchProductChoices(signal)])
      .then(([page, products]) => {
        if (!signal.aborted) setResult({ query, page, products })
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

  return (
    <div className="admin-orders">
      <nav className="checkout-actions" aria-label="Administración">
        <a href="#/admin/pedidos">Pedidos</a>
        <a href="#/admin/productos">Productos</a>
        <a href={HOME_HASH} target="_blank" rel="noopener">Ver Inicio en otra pestaña</a>
        <button type="button" onClick={endSession} disabled={logout?.pending}>Cerrar sesión</button>
      </nav>
      {logout?.error && <p role="alert">{logout.error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!current && <p role="status">Consultando anuncios…</p>}
      {current?.error && (
        <div className="checkout-actions">
          <p role="alert">{current.error}</p>
          <button type="button" onClick={() => setQuery({ ...query })}>Reintentar</button>
        </div>
      )}
      {page && (
        <>
          {editor ? (
            <BannerEditor
              key={editor.bannerId ?? 'new'}
              banner={editor}
              products={current.products}
              onCancel={() => setEditor(null)}
              onSaved={() => {
                setNotice('Anuncio guardado.')
                setEditor(null)
                setQuery({ offset: 0 })
              }}
              onSessionEnd={onSessionEnd}
            />
          ) : (
            <div className="checkout-actions">
              <button type="button" disabled={!current.products.length} onClick={() => { setNotice(''); setEditor({}) }}>Nuevo anuncio</button>
              {!current.products.length && <p>Crea un producto para poder vincular un anuncio.</p>}
            </div>
          )}
          {!page.banners.length && <p role="status">Todavía no hay anuncios.</p>}
          <ul className="product-list">
            {page.banners.map((banner) => (
              <li className="product-card" key={banner.bannerId}>
                <h2>{banner.product.name}</h2>
                <img className="admin-banner-image" src={bannerImageUrl(banner.imageUrl, true)} alt={banner.imageAlt} loading="lazy" />
                <p>Posición {banner.position} · {publicationStatus(banner)}</p>
                <button type="button" disabled={Boolean(editor)} onClick={() => { setNotice(''); setEditor(banner) }}>
                  Editar anuncio de {banner.product.name}
                </button>
              </li>
            ))}
          </ul>
          {(query.offset > 0 || page.nextOffset !== null) && (
            <nav className="checkout-actions" aria-label="Paginación de anuncios">
              <button type="button" disabled={Boolean(editor) || query.offset === 0}
                onClick={() => setQuery({ offset: query.offset - pageSize })}>Anterior</button>
              <span>Página {query.offset / pageSize + 1}</span>
              <button type="button" disabled={Boolean(editor) || page.nextOffset === null}
                onClick={() => setQuery({ offset: page.nextOffset })}>Siguiente</button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}

export default function AdminHomeBanners() {
  const [loginNotice, setLoginNotice] = useState(null)
  const onSessionEnd = useCallback(() => setLoginNotice(loginRequired), [])

  return (
    <main className="catalog">
      <h1>Publicidad de Inicio</h1>
      {loginNotice ? <AdminLogin notice={loginNotice} onLogin={() => setLoginNotice(null)} />
        : <BannersPanel onSessionEnd={onSessionEnd} />}
    </main>
  )
}
