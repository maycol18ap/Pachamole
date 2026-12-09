import assert from 'node:assert/strict'
import test from 'node:test'
import { CART_HASH, HOME_HASH, MENU_HASH, isHomeHash } from '../src/public-navigation.js'

test('la raíz y el enlace anterior abren Inicio', () => {
  assert.equal(HOME_HASH, '#/')
  for (const hash of [HOME_HASH, '', '#/inicio']) assert.ok(isHomeHash(hash))
})

test('el menú tiene su propia ruta y el carrito conserva la suya', () => {
  assert.equal(MENU_HASH, '#/menu')
  assert.equal(CART_HASH, '#/carrito')
  for (const hash of [MENU_HASH, CART_HASH, '#/checkout', '#/admin/publicidad']) {
    assert.equal(isHomeHash(hash), false)
  }
})
