import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adminSections, getAdminSection } from '../src/admin/admin-navigation.js'

test('la raíz administrativa abre la cola de pedidos con barra final o sin ella', () => {
  assert.equal(getAdminSection('#/admin'), 'orders')
  assert.equal(getAdminSection('#/admin/'), 'orders')
})

test('los enlaces del menú abren su sección administrativa con barra final o sin ella', () => {
  assert.equal(getAdminSection('#/admin/estadisticas'), 'analytics')
  for (const { id, href } of adminSections) {
    assert.equal(getAdminSection(href), id)
    assert.equal(getAdminSection(`${href}/`), id)
  }
})

test('las rutas públicas y las secciones administrativas desconocidas conservan su resolución', () => {
  for (const hash of ['', '#/', '#/menu', '#/pedido/demo', '#/administracion', '#/admin/inexistente', '#/admin/estadisticas/detalle']) {
    assert.equal(getAdminSection(hash), null)
  }
})
