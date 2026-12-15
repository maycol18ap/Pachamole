import { useEffect, useRef, useState } from 'react'
import rider from '../assets/home/pacha_rider_531ca503.svg'
import ProductDetail, { ProductImage } from '../public-menu/ProductDetail.jsx'
import { MENU_HASH } from '../public-navigation.js'
import HeroCarousel from './HeroCarousel.jsx'
import HomeExamNotice from './HomeExamNotice.jsx'
import HomeReviews from './HomeReviews.jsx'
import { fetchHomeBannerPages } from '../services/home-banners.js'
import { featuredProducts } from './home-catalog.js'

export default function HomePage({ products, loading, error, onRetry, onMenuClick, onAdd }) {
  const [inspectedProductId, setInspectedProductId] = useState(null)
  const [banners, setBanners] = useState([])
  const [riderInView, setRiderInView] = useState(false)
  const riderArea = useRef(null)
  const riderTrack = useRef(null)
  const riderLink = useRef(null)
  const featured = featuredProducts(error ? [] : products)
  const inspectedProduct = products.find(({ productId }) => productId === inspectedProductId)

  useEffect(() => {
    const controller = new AbortController()

    async function loadBanners() {
      try {
        for await (const page of fetchHomeBannerPages(controller.signal)) {
          if (controller.signal.aborted) return
          if (page.length) setBanners((current) => [...current, ...page])
        }
      } catch {
        // Conserva los anuncios que llegaron antes de un fallo de paginación.
      }
    }

    loadBanners()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const area = riderArea.current
    const track = riderTrack.current
    const link = riderLink.current
    const layoutObserver = new ResizeObserver(() => {
      const bounds = area.getBoundingClientRect()
      const start = track.getBoundingClientRect()
      const text = link.getBoundingClientRect()
      const crossingY = text.top + text.height / 2 - (start.top + start.height / 2)

      track.style.setProperty('--rider-left-x', `${bounds.left - start.left}px`)
      track.style.setProperty('--rider-right-x', `${bounds.right - start.right}px`)
      track.style.setProperty('--rider-cross-y', `${Math.min(crossingY, bounds.bottom - start.bottom)}px`)
    })
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      setRiderInView(entry.isIntersecting)
    })

    layoutObserver.observe(area)
    layoutObserver.observe(track)
    layoutObserver.observe(link)
    visibilityObserver.observe(area)
    return () => {
      layoutObserver.disconnect()
      visibilityObserver.disconnect()
    }
  }, [])

  return (
    <>
      <h1 className="public-visually-hidden">Pachamole Bolivia</h1>
      <HeroCarousel slides={banners} onInspect={setInspectedProductId} />
      <div className="public-home-cta">
        <a className="public-home-action" href={MENU_HASH} onClick={onMenuClick}>Ver menú</a>
      </div>

      {(featured.length > 0 || loading || error) && (
        <section className="public-menu public-home-featured" aria-labelledby="public-featured-title">
          <h2 id="public-featured-title">Destacados</h2>
          <div className="public-product-grid">
            {featured.map((product) => (
              <article className="public-product" key={product.productId}>
                <button
                  type="button"
                  className="public-product-image"
                  aria-label={`Ver detalle de ${product.name}`}
                  onClick={() => setInspectedProductId(product.productId)}
                >
                  <ProductImage product={product} />
                </button>
                <div className="public-product-copy">
                  <h3>{product.name}</h3>
                  {product.description && <p>{product.description}</p>}
                </div>
                <button
                  type="button"
                  className="public-home-action"
                  onClick={() => setInspectedProductId(product.productId)}
                >
                  Ver producto
                </button>
              </article>
            ))}
          </div>
          {(loading || error) && (
            <div className="public-menu-status">
              {loading && <p role="status">Cargando destacados…</p>}
              {error && (
                <>
                  <p role="alert">{error}</p>
                  <button className="public-action" type="button" onClick={onRetry}>Reintentar</button>
                </>
              )}
            </div>
          )}
        </section>
      )}

      <HomeExamNotice />

      <section className="public-home-rider" ref={riderArea} aria-label="Menú Pachamole">
        <div className="public-home-rider-track" ref={riderTrack} data-in-view={riderInView}>
          <div className="public-home-rider-route">
            <img src={rider} alt="" width="899" height="683" loading="lazy" />
          </div>
        </div>
        <a ref={riderLink} href={MENU_HASH} onClick={onMenuClick}>
          Tu antojo favorito,
          <strong>a un <span>clic de distancia.</span></strong>
        </a>
      </section>
      <HomeReviews />
      {inspectedProductId && (
        <ProductDetail
          product={inspectedProduct}
          loading={loading}
          error={error}
          onRetry={onRetry}
          onClose={() => setInspectedProductId(null)}
          onAdd={onAdd}
        />
      )}
    </>
  )
}
