# Catálogo editable desde administración

El equipo de Pachamole cargará las doce fichas oficiales desde `design-source/catalogo/` y luego podrá dar de alta productos, editar el texto y reemplazar fotos desde el panel. Express ya pagina el catálogo y protege las escrituras de productos con sesión y origen. El menú tiene una presentación por UUID en React.

1. Añadir una migración aditiva para la descripción, el texto alternativo y una tabla de fotos WebP en PostgreSQL. Para este catálogo se reutilizan PostgreSQL, Prisma, Multer y Sharp. Se mantienen los UUID existentes y se evita un servicio de almacenamiento adicional.
2. Extender la importación oficial para asociar cada WebP por el campo `foto` y completar la presentación inicial. Preservar datos editados en el panel y el comportamiento actual ante conflictos comerciales.
3. Publicar descripción, texto alternativo y URL versionada en `GET /api/products`. Reutilizar la guarda de administración para el listado y las escrituras JSON o multipart. Validar el archivo y guardar sus bytes junto al producto en la misma transacción.
4. Leer la ficha desde Express en React y añadir una vista administrativa de productos con los estilos del panel. Conservar las rutas de compra, el fallback de imagen y la paginación.
5. Probar la migración y la importación repetible en PostgreSQL descartable, el alta y reemplazo de foto con sesión, el rechazo de archivos inválidos, el menú público y el flujo de compra. Ejecutar las suites, lint y build.

La publicación de una foto corresponde a imágenes de catálogo. Los comprobantes siguen en su almacenamiento privado. La reversión de código puede conservar la migración aditiva y las fichas ya cargadas.
