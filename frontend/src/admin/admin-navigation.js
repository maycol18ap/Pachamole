export const adminSections = [
  { id: 'orders', title: 'Cola de pedidos', href: '#/admin/pedidos' },
  { id: 'products', title: 'Productos', href: '#/admin/productos' },
  { id: 'banners', title: 'Publicidad de Inicio', href: '#/admin/publicidad' },
  { id: 'reviews', title: 'Reseñas', href: '#/admin/resenas' },
  { id: 'analytics', title: 'Estadísticas', href: '#/admin/estadisticas' },
]

export function getAdminSection(hash) {
  const path = hash.replace(/\/+$/, '')
  if (path === '#/admin') return 'orders'
  return adminSections.find(({ href }) => href === path)?.id ?? null
}
