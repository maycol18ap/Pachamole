# Fotos y banners en Supabase Storage

- Preparar el cambio sobre una instantánea local del #66. Las rutas de Express y los bytes existentes en PostgreSQL se conservan mientras se verifican las copias.
- Inventariar IDs y versiones en solo lectura. Las fotos van a `media-publica/productos/<id>/<versión>.webp` y los banners a `media-privada/banners/<id>/<versión>.webp`. Express seguirá autorizando la lectura de anuncios y su vista previa.
- Añadir una referencia nullable por imagen. El comando de copia sube sin sobrescribir, vuelve a descargar y comprueba formato e integridad. Solo guarda la ruta si los bytes y la versión originales siguen vigentes. Los reemplazos en administración limpian la referencia en la misma escritura.
- Probar simulación, lectura, errores, repetición y reemplazo concurrente en PostgreSQL descartable con un doble HTTP de Storage. Ejecutar en desarrollo solamente el inventario antes de revisar la copia real.
- Conservar los BYTEA como respaldo. Para volver a servirlos exclusivamente, retirar las variables de Storage y reiniciar Express. Los comprobantes quedan fuera de esta migración.

## Subidas desde Administración

- Validar la ficha, asignar su UUID si es nueva y publicar la versión WebP en el bucket correspondiente. Confirmar la descarga antes de persistir la imagen y la referencia en la misma escritura Prisma.
- Ante un fallo de Storage, devolver un error a Administración y conservar los bytes, versión y referencia que ya tenía la ficha. Las lecturas antiguas conservan su respaldo. Los cambios de texto siguen independientes del bucket.
- Añadir una selección explícita de banner al script para copiar una sola ficha ya publicada. Mantener la comparación de versión y bytes antes de actualizar su referencia.
- Probar subidas y reemplazos en PostgreSQL descartable y repetir el caso exitoso en Supabase de desarrollo con fichas de prueba. Verificar bytes de Storage, referencia y entrega pública antes de copiar el banner pendiente.
- Para volver a la versión previa, retirar el cambio de API y conservar las columnas y objetos versionados.
