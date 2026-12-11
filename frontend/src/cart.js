const priceFormatter = new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' })

export function formatPrice(priceMinor) {
  return priceFormatter.format(priceMinor / 100)
}

export function cartReducer(cart, action) {
  switch (action.type) {
    case 'clear':
      return new Map()
    case 'add':
    case 'add-many': {
      const { productId, available } = action.product
      const added = action.type === 'add' ? 1 : action.quantity
      if (!available || !Number.isSafeInteger(added) || added < 1) return cart

      const quantity = (cart.get(productId) ?? 0) + added
      if (!Number.isSafeInteger(quantity)) return cart

      return new Map(cart).set(productId, quantity)
    }
    case 'decrease': {
      const quantity = cart.get(action.productId)
      if (quantity === undefined || quantity <= 1) return cart

      return new Map(cart).set(action.productId, quantity - 1)
    }
    case 'remove': {
      if (!cart.has(action.productId)) return cart

      const updated = new Map(cart)
      updated.delete(action.productId)
      return updated
    }
    default:
      return cart
  }
}

export function summarizeCart(products, cart) {
  const lines = []
  let subtotalMinor = 0

  for (const product of products) {
    const quantity = cart.get(product.productId)
    if (quantity === undefined) continue

    const lineSubtotalMinor = product.priceMinor * quantity
    lines.push({ product, quantity, subtotalMinor: lineSubtotalMinor })
    subtotalMinor += lineSubtotalMinor
  }

  return { lines, subtotalMinor }
}
