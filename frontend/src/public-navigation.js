export const HOME_HASH = '#/'
export const MENU_HASH = '#/menu'
export const DELIVERIES_HASH = '#/entregas'
export const ABOUT_HASH = '#/nosotros'
export const CART_HASH = '#/carrito'
export const TRACK_ORDER_HASH = '#/rastrear-pedido'
export const TRACKING_PREFIX = '#/pedido/'

export function isHomeHash(hash) {
  return hash === '' || hash === HOME_HASH || hash === '#/inicio'
}
