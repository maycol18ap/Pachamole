export const HOME_HASH = '#/'
export const MENU_HASH = '#/menu'
export const DELIVERIES_HASH = '#/entregas'
export const ABOUT_HASH = '#/nosotros'
export const CART_HASH = '#/carrito'

export function isHomeHash(hash) {
  return hash === '' || hash === HOME_HASH || hash === '#/inicio'
}
