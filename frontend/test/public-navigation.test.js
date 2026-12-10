import assert from 'node:assert/strict'
import test from 'node:test'
import { ABOUT_HASH, CART_HASH, DELIVERIES_HASH, HOME_HASH, MENU_HASH, isHomeHash } from '../src/public-navigation.js'

test('la raíz y el enlace anterior abren Inicio', () => {
  assert.equal(HOME_HASH, '#/')
  for (const hash of [HOME_HASH, '', '#/inicio']) assert.ok(isHomeHash(hash))
})

test('Menú, Entregas, Nosotros y Carrito tienen rutas propias', () => {
  assert.equal(MENU_HASH, '#/menu')
  assert.equal(DELIVERIES_HASH, '#/entregas')
  assert.equal(ABOUT_HASH, '#/nosotros')
  assert.equal(CART_HASH, '#/carrito')
  for (const hash of [MENU_HASH, DELIVERIES_HASH, ABOUT_HASH, CART_HASH, '#/checkout', '#/admin/publicidad']) {
    assert.equal(isHomeHash(hash), false)
  }
})
