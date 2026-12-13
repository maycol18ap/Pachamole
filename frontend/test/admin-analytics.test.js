import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatPrice } from '../src/cart.js'
import { fetchAdminAnalytics, fetchAdminAnalyticsSummary, fetchAdminProductCatalog } from '../src/services/admin.js'

const productId = '8507c03c-a41e-4451-b32a-21821d56b728'

test('consulta cada agrupación y envía el nextOffset de Express con la sesión administrativa', async (context) => {
  const signal = new AbortController().signal
  const byUniversity = { rows: [{ universityId: 'udi', orderCount: 3, foodTotalMinor: 8465 }], nextOffset: null }
  const byProduct = { rows: [{ productId, quantity: 2, foodTotalMinor: 2805 }], nextOffset: 37 }
  const lastPage = { rows: [], nextOffset: null }
  const request = context.mock.method(globalThis, 'fetch')
  const limit = 20

  request.mock.mockImplementationOnce(async () => Response.json(byUniversity))
  assert.deepEqual(await fetchAdminAnalytics({ groupBy: 'university', limit, offset: 0 }, signal), byUniversity)
  request.mock.mockImplementationOnce(async () => Response.json(byProduct))
  const page = await fetchAdminAnalytics({ groupBy: 'product', limit, offset: 0 }, signal)
  assert.deepEqual(page, byProduct)
  request.mock.mockImplementationOnce(async () => Response.json(lastPage))
  assert.deepEqual(await fetchAdminAnalytics({ groupBy: 'product', limit, offset: page.nextOffset }, signal), lastPage)

  assert.deepEqual(request.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(options.credentials, 'include')
    assert.equal(options.signal, signal)
    const { pathname, searchParams } = new URL(url, 'https://pachamole.example.test')
    assert.equal(pathname, '/api/admin/analytics')
    return Object.fromEntries(searchParams)
  }), [
    { groupBy: 'university', limit: '20', offset: '0' },
    { groupBy: 'product', limit: '20', offset: '0' },
    { groupBy: 'product', limit: '20', offset: '37' },
  ])
  assert.equal(formatPrice(byUniversity.rows[0].foodTotalMinor), 'Bs\u00a084,65')
  assert.equal(formatPrice(page.rows[0].foodTotalMinor), 'Bs\u00a028,05')
})

test('distingue la sesión vencida de una respuesta de estadísticas inválida', async (context) => {
  const request = context.mock.method(globalThis, 'fetch')
  const query = { groupBy: 'product', limit: 20, offset: 20 }
  request.mock.mockImplementationOnce(async () => Response.json({ error: { message: 'Sesión requerida.' } }, { status: 401 }))
  await assert.rejects(fetchAdminAnalytics(query), { status: 401, message: 'Sesión requerida.' })
  request.mock.mockImplementationOnce(async () => Response.json({ rows: [], nextOffset: 20 }))
  await assert.rejects(fetchAdminAnalytics(query), { message: 'No pudimos consultar las estadísticas. Inténtalo de nuevo.' })
})

test('el resumen pide el período con la sesión administrativa y propaga un fallo de consulta', async (context) => {
  const totals = { foodTotalMinor: 0, orderCount: 0, quantity: 0, averageTicketMinor: 0 }
  const summary = {
    period: 'today', timeZone: 'America/La_Paz',
    current: { startDate: '2026-12-11', endDate: '2026-12-11', totals },
    previous: { startDate: '2026-12-10', endDate: '2026-12-10', totals },
    daily: [{ date: '2026-12-11', foodTotalMinor: 0 }], universities: [], topProducts: [],
  }
  const signal = new AbortController().signal
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json(summary))
  assert.deepEqual(await fetchAdminAnalyticsSummary('today', signal), summary)
  const [url, options] = request.mock.calls[0].arguments
  assert.equal(new URL(url, 'https://pachamole.example.test').pathname, '/api/admin/analytics/summary')
  assert.equal(new URL(url, 'https://pachamole.example.test').search, '?period=today')
  assert.deepEqual(options, { credentials: 'include', signal })

  request.mock.mockImplementationOnce(async () => Response.json({ error: { message: 'Error temporal.' } }, { status: 503 }))
  await assert.rejects(fetchAdminAnalyticsSummary('30d'), { message: 'Error temporal.', status: 503 })
})

test('el catálogo administrativo recorre las páginas e incluye productos inactivos', async (context) => {
  const inactiveProduct = { productId, name: 'Taco de temporada', active: false }
  const pages = [{ products: [], nextOffset: 100 }, { products: [inactiveProduct], nextOffset: null }]
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json(pages.shift()))

  assert.deepEqual(await fetchAdminProductCatalog(), [inactiveProduct])
  assert.deepEqual(request.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(options.credentials, 'include')
    const { pathname, searchParams } = new URL(url, 'https://pachamole.example.test')
    assert.equal(pathname, '/api/admin/products')
    return searchParams.get('offset')
  }), ['0', '100'])
})
