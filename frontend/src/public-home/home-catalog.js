// UUID de las fichas compartidas por el seed y la importación oficial.
const nachosPachaId = 'a89489ac-32e0-456a-80fe-1b9e99c8ca59'
const elOriginarioId = '8507c03c-a41e-4451-b32a-21821d56b728'
export function featuredProducts(products) {
  return [nachosPachaId, elOriginarioId].map((id) => products.find(({ productId }) => productId === id)).filter(Boolean)
}
