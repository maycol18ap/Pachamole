# Publicidad de Inicio · #66

- Administración podrá cargar, reemplazar, ordenar y desactivar banners, y asignar cada uno a una ficha existente. Al pulsar un anuncio se abrirá el mismo detalle que usa Menú.
- El catálogo ya almacena fotos en PostgreSQL con Prisma y valida imágenes en Express. La publicidad usará una tabla propia con referencia al producto y la sesión administrativa existente.
- Añadir una migración aditiva, rutas paginadas, un editor en `#/admin/publicidad` y la consulta del carrusel al entrar a Inicio. Las dos imágenes de Diseño quedan disponibles para la primera carga desde el panel.
- Express publicará anuncios activos de productos visibles y disponibles. Si el arte imprime un precio, el editor podrá exigir que coincida con el precio del catálogo. El precio del pedido sigue en el catálogo y lo valida Express.
- Verificar permisos, límites de imagen, reemplazo, orden, producto asociado, exclusión por disponibilidad y precio, y navegación con carrito en escritorio y móvil. Ejecutar pruebas del backend, lint, test y build del frontend.
- Para revertir, desplegar la versión anterior de la API y la interfaz y conservar la tabla de anuncios. Mantener la migración aditiva evita perder los banners ya cargados.
