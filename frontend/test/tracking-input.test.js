import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { test } from 'node:test'
import { resolveTrackingInput } from '../src/tracking-input.js'

const app = new URL('https://pachamole.example/')
const token = Buffer.from(Array.from({ length: 32 }, (_, index) => 255 - index)).toString('base64url')
const hash = `#/pedido/${token}`
const link = `${app.origin}/${hash}`

test('un código privado válido lleva al seguimiento existente', () => {
  assert.deepEqual(resolveTrackingInput(`  ${token}\n`, app), { hash })

  const tokenStartingLikePublicId = `PM-${'A'.repeat(40)}`
  assert.deepEqual(resolveTrackingInput(tokenStartingLikePublicId, app), { hash: `#/pedido/${tokenStartingLikePublicId}` })
})

test('reconoce el enlace de la aplicación y devuelve solo la ruta privada validada', () => {
  assert.deepEqual(resolveTrackingInput(` ${link} `, app), { hash })
  assert.deepEqual(resolveTrackingInput(`${app.origin}/?ref=prueba${hash}`, app), { hash })
  const local = new URL('http://localhost:5173/')
  assert.deepEqual(resolveTrackingInput(`${local.origin}/${hash}`, local), { hash })
})

test('distingue un campo vacío, un código incorrecto y un número público', () => {
  assert.match(resolveTrackingInput('   ', app).error, /Ingresa tu código/)
  assert.match(resolveTrackingInput('PM-0A1B2C3D4E5F678901', app).error, /número público.*código privado/)
  for (const invalid of ['abc', `${token}=`, token.slice(1), `${token.slice(0, -1)}B`]) {
    assert.match(resolveTrackingInput(invalid, app).error, /formato incorrecto/)
  }
})

test('rechaza enlaces de otro origen, puerto o protocolo', () => {
  for (const base of ['https://otro.example', `${app.origin}:444`, `http://${app.host}`, `https://${app.host}.otro.example`]) {
    assert.match(resolveTrackingInput(`${base}/${hash}`, app).error, /de este sitio/)
  }
})

test('rechaza rutas distintas, credenciales, fragmentos alterados y enlaces incompletos', () => {
  for (const invalid of [
    hash,
    `//${app.host}/${hash}`,
    `https:/${app.host}/${hash}`,
    `https://[invalido]/${hash}`,
    `https://usuario@${app.host}/${hash}`,
    `${app.origin}/otra-ruta${hash}`,
    `${app.origin}/api/orders/track/${token}`,
    `${app.origin}/#/pedido/PM-0A1B2C3D4E5F678901`,
    `${app.origin}/#/rastrear-pedido`,
    `${link}/otra-ruta`,
    `${link}?otra=1`,
    `${link}%20`,
  ]) {
    assert.match(resolveTrackingInput(invalid, app).error, /enlace de seguimiento válido/)
  }
})
