# Reseñas de pedidos entregados

- El MVP prevé reseñas con enlace privado. El seguimiento ya autentica por token y la consola por sesión y origen. Inicio puede incluir la sección antes del pie sin depender del catálogo.
- Añadir una tabla de reseñas en Prisma y PostgreSQL, con una por pedido y moderación pendiente, publicada u oculta. Permitir el envío desde un pedido entregado y devolver un indicador privado de recepción.
- Implementar el formulario, la cola paginada de Administración y el listado público de hasta seis reseñas aprobadas. Publicar solo estrellas y comentario como texto. La administración revisa que el comentario no contenga datos personales antes de publicarlo.
- Verificar la migración en PostgreSQL local descartable, la deduplicación concurrente, la autorización y la visibilidad antes y después de moderar. Ejecutar las pruebas del backend y del frontend y comprobar el recorrido en navegador con datos ficticios.
- Para revertir, retirar las rutas y vistas y desplegar el código anterior. Conservar la tabla aditiva y sus datos.

## Firma pública opcional

- Añadir un campo opcional de hasta 40 caracteres en el formulario de reseña, con aviso de publicación. Guardar solo la firma que escribe el cliente en una columna nullable nueva, sin copiar el nombre del pedido.
- Mostrar la firma en moderación y, si se aprueba, junto a su inicial en Inicio. Conservar la respuesta pública anterior para las reseñas anónimas y no rellenar las ya existentes.
- Probar la migración en una base descartable y verificar reseñas anónimas y firmadas, campos inválidos y publicación solo tras aprobación. Para revertir, conservar la columna adicional y retirar el código que la utiliza.

## Correcciones previas a la publicación

- Ajustar el texto de confirmación del comprobante y del aviso de exámenes. Conservar el flujo de pago y los recursos visuales.
- Validar el token y la entrega antes de leer el cuerpo de la reseña, rechazar Unicode malformado y controles bidireccionales, y enviar `no-store` también en errores. Cubrir con pruebas el orden de validación, las respuestas del parser y el límite de solicitudes.
- Mantener la confianza en el proxy desactivada hasta verificar la ruta real de entrada a Railway. Revisar en solo lectura el destino, los permisos y los objetos de costos. La reconciliación del historial queda como propuesta.
- Ejecutar lint, pruebas, build y un recorrido con PostgreSQL descartable, incluyendo el estado sin pedidos ni reseñas. El código previo puede seguir usando el esquema aditivo existente.
