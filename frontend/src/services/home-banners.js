import { apiBaseUrl, fetchApiJson } from './api.js'

export function bannerImageUrl(path, admin = false) {
  const prefix = admin ? '/api/admin/home-banners/' : '/api/home-banners/'
  return typeof path === 'string' && path.startsWith(prefix) ? apiBaseUrl + path : null
}

export async function* fetchHomeBannerPages(signal) {
  const message = 'No se pudo cargar la publicidad de Inicio.'
  let offset = 0
  while (offset !== null) {
    const page = await fetchApiJson(`/api/home-banners?limit=50&offset=${offset}`, signal, message)
    if (!Array.isArray(page?.banners)
      || (page.nextOffset !== null && (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset))) {
      throw new Error(message)
    }
    const banners = []
    for (const banner of page.banners) {
      const image = bannerImageUrl(banner?.imageUrl)
      if (image && typeof banner.bannerId === 'string' && typeof banner.productId === 'string'
        && typeof banner.imageAlt === 'string'
        && (banner.expectedPriceMinor === null || Number.isSafeInteger(banner.expectedPriceMinor))) {
        banners.push({ ...banner, image })
      }
    }
    yield banners
    offset = page.nextOffset
  }
}
