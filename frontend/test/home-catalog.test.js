import assert from 'node:assert/strict'
import test from 'node:test'
import { featuredProducts } from '../src/public-home/home-catalog.js'
import { fetchHomeBannerPages } from '../src/services/home-banners.js'

const nachos = { productId: 'a89489ac-32e0-456a-80fe-1b9e99c8ca59', name: 'Nachos de la casa' }
const originario = { productId: '8507c03c-a41e-4451-b32a-21821d56b728', name: 'El Originario' }
const combo = {
  productId: 'acc30742-2ebb-4783-a731-96232109af1b', name: 'Pacha al Paso', available: true, priceMinor: 3500,
}

test('Inicio conserva el orden de Diseño y usa las fichas vigentes aunque cambie su nombre', () => {
  assert.deepEqual(featuredProducts([originario, combo, nachos]), [nachos, originario])
  assert.deepEqual(featuredProducts([originario]), [originario])
})

test('Inicio recibe los anuncios y su producto vinculado antes de consultar la siguiente página', async (t) => {
  const offsets = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    offsets.push(new URL(url, 'https://pachamole.example.test').searchParams.get('offset'))
    return Response.json({
      banners: [{
        bannerId: '1', productId: combo.productId, imageAlt: 'Anuncio del combo',
        expectedPriceMinor: 3500, imageUrl: '/api/home-banners/1/image/foto',
      }],
      nextOffset: 50,
    })
  })
  const pages = fetchHomeBannerPages()
  const first = await pages.next()
  assert.equal(first.value[0].productId, combo.productId)
  assert.deepEqual(offsets, ['0'])
  await assert.rejects(pages.next(), /No se pudo cargar la publicidad/)
  assert.deepEqual(offsets, ['0', '50'])
})

test('El carrusel recorre páginas vacías y usa solo rutas de imagen de Express', async (t) => {
  const paths = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { pathname, searchParams } = new URL(url, 'https://pachamole.example.test')
    paths.push([pathname, searchParams.get('offset')])
    const banners = [
      { bannerId: '1', productId: combo.productId, imageAlt: 'Anuncio', expectedPriceMinor: null, imageUrl: '/api/home-banners/1/image/foto' },
      { bannerId: '2', productId: combo.productId, imageAlt: 'Externo', expectedPriceMinor: null, imageUrl: 'https://example.com/banner' },
    ]
    return Response.json(searchParams.get('offset') === '0' ? { banners: [], nextOffset: 50 } : { banners, nextOffset: null })
  })
  const result = []
  for await (const page of fetchHomeBannerPages()) result.push(...page)
  assert.deepEqual(paths, [['/api/home-banners', '0'], ['/api/home-banners', '50']])
  assert.equal(result.length, 1)
  assert.equal(result[0].image, '/api/home-banners/1/image/foto')
})
