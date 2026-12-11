import { useEffect, useRef, useState } from 'react'
import { formatPrice } from '../cart.js'
import { productPhotoUrl } from '../services/products.js'

export function ProductImage({ product }) {
  const image = productPhotoUrl(product.imageUrl)
  const [failedImage, setFailedImage] = useState(null)
  if (!image || failedImage === image) return <span className="public-no-image">Sin foto</span>
  return <img src={image} alt={product.imageAlt || product.name} loading="lazy" onError={() => setFailedImage(image)} />
}

export function Availability({ available }) {
  return (
    <span className="public-availability" data-available={available}>
      {available ? 'Disponible' : 'Agotado'}
    </span>
  )
}

export default function ProductDetail({ product, loading, error, onRetry, onClose, onAdd }) {
  const dialog = useRef(null)
  const [quantity, setQuantity] = useState(1)

  useEffect(() => {
    dialog.current.showModal()
  }, [])

  function confirm() {
    if (!product?.available) return
    onAdd(product, quantity)
    dialog.current.close()
  }

  return (
    <dialog
      className="public-detail"
      ref={dialog}
      aria-labelledby="public-detail-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.currentTarget === event.target) dialog.current.close()
      }}
    >
      <div className="public-detail-inner">
        <button
          className="public-detail-close"
          type="button"
          aria-label="Cerrar detalle del producto"
          onClick={() => dialog.current.close()}
        >×</button>
        {product ? (
          <>
            <div className="public-detail-image"><ProductImage product={product} /></div>
            <div className="public-detail-copy">
              <div className="public-detail-row">
                <p>{product.category.name}</p>
                <Availability available={product.available} />
              </div>
              <h2 id="public-detail-title">{product.name}</h2>
              {product.description && <p>{product.description}</p>}
              <div className="public-detail-row public-detail-total">
                <span className="public-price">{formatPrice(product.priceMinor * quantity)}</span>
                {product.available && (
                  <div className="public-quantity-control">
                    <button
                      type="button"
                      aria-label="Disminuir cantidad"
                      disabled={quantity === 1}
                      onClick={() => setQuantity((current) => current - 1)}
                    >−</button>
                    <span aria-live="polite">{quantity}</span>
                    <button
                      type="button"
                      aria-label="Aumentar cantidad"
                      onClick={() => setQuantity((current) => current + 1)}
                    >+</button>
                  </div>
                )}
              </div>
              <button className="public-action public-action-add" type="button" disabled={!product.available} onClick={confirm}>
                {product.available ? 'Añadir al carrito' : 'Agotado'}
              </button>
            </div>
          </>
        ) : (
          <div className="public-detail-copy public-detail-status">
            <h2 id="public-detail-title">Detalle del producto</h2>
            {loading && <p role="status">Cargando producto…</p>}
            {error && (
              <>
                <p role="alert">{error}</p>
                <button className="public-action" type="button" onClick={onRetry}>Reintentar</button>
              </>
            )}
            {!loading && !error && <p role="status">Este producto ya no está en el menú.</p>}
          </div>
        )}
      </div>
    </dialog>
  )
}
