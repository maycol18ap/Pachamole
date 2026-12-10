import thinking from '../assets/about/pacha_pensando_1d7986a7.svg'
import trash from '../assets/cart/basurero_0ac9f2fe.svg'
import { formatPrice, summarizeCart } from '../cart.js'
import { Availability, ProductImage } from '../public-menu/ProductDetail.jsx'
import { MENU_HASH } from '../public-navigation.js'
import './public-cart.css'

function CartLine({ product, quantity, subtotalMinor, onChange }) {
  const { productId, name, available, description } = product

  return (
    <li className="public-cart-line">
      <div className="public-cart-photo"><ProductImage product={product} /></div>
      <div className="public-cart-details">
        <h2>{name}</h2>
        {description && <p>{description}</p>}
        {!available && <Availability available={false} />}
      </div>
      <div className="public-cart-quantity public-quantity-control" role="group" aria-label={`Cantidad de ${name}`}>
        <button
          type="button"
          aria-label={`Disminuir cantidad de ${name}`}
          disabled={quantity === 1}
          onClick={() => onChange({ type: 'decrease', productId })}
        >−</button>
        <span>{quantity}</span>
        <button
          type="button"
          aria-label={`Aumentar cantidad de ${name}`}
          disabled={!available}
          onClick={() => onChange({ type: 'add', product })}
        >+</button>
      </div>
      <div className="public-cart-line-end">
        <span className="public-price">{formatPrice(subtotalMinor)}</span>
        <button
          className="public-cart-remove"
          type="button"
          aria-label={`Quitar ${name} del carrito`}
          onClick={() => onChange({ type: 'remove', productId })}
        >
          <img src={trash} alt="" />
        </button>
      </div>
    </li>
  )
}

function CartSummary({ count, subtotalMinor }) {
  return (
    <div className="public-cart-summary">
      <div className="public-cart-totals">
        <div>
          <h2>Tu carrito</h2>
          <p>{count} {count === 1 ? 'artículo en tu pedido' : 'artículos en tu pedido'}</p>
        </div>
        <p className="public-cart-subtotal">
          Subtotal <strong className="public-price">{formatPrice(subtotalMinor)}</strong>
        </p>
      </div>
      <p className="public-cart-note">El servidor confirmará el subtotal al registrar el pedido.</p>
      <a className="public-action public-cart-checkout" href="#/checkout">Finalizar pedido</a>
    </div>
  )
}

export default function CartPage({ products, cart, onChange }) {
  const { lines, subtotalMinor } = summarizeCart(products, cart)
  const count = lines.reduce((total, line) => total + line.quantity, 0)

  return (
    <div className={count > 0 ? 'public-cart-panel' : 'public-cart-content'}>
      <h1 className="public-cart-title">Productos</h1>
      <span className="public-visually-hidden" role="status">
        {count > 0 ? `${count} ${count === 1 ? 'artículo' : 'artículos'}. Subtotal: ${formatPrice(subtotalMinor)}` : 'Tu carrito está vacío'}
      </span>
      {count > 0 ? (
        <>
          <ul className="public-cart-lines">
            {lines.map((line) => (
              <CartLine key={line.product.productId} {...line} onChange={onChange} />
            ))}
          </ul>
          <CartSummary count={count} subtotalMinor={subtotalMinor} />
        </>
      ) : (
        <div className="public-cart-empty">
          <img src={thinking} alt="" />
          <h2>Tu carrito está vacío</h2>
          <p>Agrega tacos, nachos, burritos, quesadillas o combos desde nuestro menú para armar tu pedido.</p>
          <a className="public-action" href={MENU_HASH}>Explorar el Menú</a>
        </div>
      )}
    </div>
  )
}
