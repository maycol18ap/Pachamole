import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cartReducer, summarizeCart } from '../src/cart.js'

const originario = {
  productId: '8507c03c-a41e-4451-b32a-21821d56b728',
  name: 'El Originario',
  priceMinor: 1500,
  available: true,
}
const addOriginario = { type: 'add', product: originario }

test('agrega dos unidades del mismo productId en una línea de 3000 centavos', () => {
  const first = cartReducer(new Map(), addOriginario)
  const second = cartReducer(first, { type: 'add', product: { ...originario } })

  assert.equal(first.get(originario.productId), 1)
  assert.deepEqual(summarizeCart([originario], second), {
    lines: [{ product: originario, quantity: 2, subtotalMinor: 3000 }],
    subtotalMinor: 3000,
  })
})

test('suma los subtotales de distintos productos en centavos', () => {
  const extra = { productId: 'extra', priceMinor: 275, available: true }
  const cart = cartReducer(cartReducer(new Map(), addOriginario), { type: 'add', product: extra })
  const { lines, subtotalMinor } = summarizeCart([originario, extra], cart)

  assert.deepEqual(lines.map((line) => line.subtotalMinor), [1500, 275])
  assert.equal(subtotalMinor, 1775)
})

test('agrega la cantidad del detalle a la misma línea del carrito', () => {
  const { productId } = originario
  const cart = cartReducer(new Map(), addOriginario)
  const updated = cartReducer(cart, { type: 'add-many', product: originario, quantity: 2 })

  assert.equal(cart.get(productId), 1)
  assert.equal(updated.get(productId), 3)
  assert.equal(summarizeCart([originario], updated).subtotalMinor, 4500)
})

test('el detalle rechaza cantidades inválidas y productos agotados', () => {
  const cart = new Map()
  const addMany = { type: 'add-many', product: originario, quantity: 2 }

  for (const quantity of [undefined, 0, -1, 1.5, '2', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(cartReducer(cart, { ...addMany, quantity }), cart)
  }
  assert.equal(cartReducer(cart, { ...addMany, product: { ...originario, available: false } }), cart)
})

test('disminuye hasta 1 y quita la última línea solo con Quitar', () => {
  const { productId } = originario
  const twoUnits = cartReducer(cartReducer(new Map(), addOriginario), addOriginario)
  const decrease = { type: 'decrease', productId }
  const oneUnit = cartReducer(twoUnits, decrease)

  assert.equal(oneUnit.get(productId), 1)
  assert.equal(cartReducer(oneUnit, decrease), oneUnit)

  const empty = cartReducer(oneUnit, { type: 'remove', productId })
  assert.deepEqual(summarizeCart([originario], empty), { lines: [], subtotalMinor: 0 })
  assert.equal(cartReducer(empty, decrease), empty)
})

for (const quantity of [0, -1, 1.5]) {
  test(`las acciones mantienen pasos de una unidad con una cantidad externa de ${quantity}`, () => {
    const { productId } = originario
    const add = { ...addOriginario, quantity }
    const decrease = { type: 'decrease', productId, quantity }

    const oneUnit = cartReducer(new Map(), add)
    const twoUnits = cartReducer(oneUnit, add)
    const decreased = cartReducer(twoUnits, decrease)

    assert.equal(oneUnit.get(productId), 1)
    assert.equal(twoUnits.get(productId), 2)
    assert.equal(decreased.get(productId), 1)
    assert.equal(cartReducer(decreased, decrease).get(productId), 1)
  })
}

test('bloquea un producto agotado, incluso si ya está en el carrito', () => {
  const empty = new Map()
  const cart = cartReducer(empty, addOriginario)
  const addUnavailable = { type: 'add', product: { ...originario, available: false } }

  assert.equal(cartReducer(empty, addUnavailable), empty)
  assert.equal(cartReducer(cart, addUnavailable), cart)
})
