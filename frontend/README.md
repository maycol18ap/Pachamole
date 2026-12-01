# Frontend de Pachamole

## Arranque del catálogo

1. Sigue el [arranque desde un clon nuevo](../README.md#primer-arranque-en-local). Prepara una base PostgreSQL local descartable, aplica la migración y carga los nueve productos con `pnpm --dir backend db:seed`. [Guía de PostgreSQL y del seed](../backend/prisma/README.md).
2. Desde la raíz, ejecuta `pnpm --dir backend db:check` para comprobar la conexión a PostgreSQL. Inicia `pnpm --dir backend dev` y, en otra terminal, `pnpm --dir frontend dev --strictPort`.
3. Abre `http://localhost:5173`, el origen permitido por el CORS de Express. Si el puerto está ocupado, libéralo antes de arrancar Vite.

El navegador usa `http://localhost:3000` como URL base de Express. Para cambiarla, copia `frontend/.env.example` a `frontend/.env.local` y ajusta `VITE_API_BASE_URL` sin incluir el sufijo `/api`. Vuelve a iniciar Vite después de cambiarla. Para el build, establece la variable antes de compilar. Las variables `VITE_*` son públicas.

Si el menú muestra «Ocurrió un error interno», consulta `curl -i http://localhost:3000/api/products` con Express iniciado. Un `500 INTERNAL_ERROR` viene del servidor. Comprueba que PostgreSQL esté iniciado, que `backend/.env` tenga una `DATABASE_URL` válida y que la migración se haya aplicado a la base configurada. `/api/health` solo comprueba que Express responde.

## Comprobación manual

- Con el seed cargado, abre el menú. Aparecen seis productos con precios en bolivianos. El combo Nachos Pacha figura como «Agotado» y su botón está deshabilitado. «Cargar más» muestra los tres productos restantes.
- Detén Express antes de abrir el menú. Debe aparecer un mensaje de error con «Reintentar». Vuelve a iniciar Express y pulsa el botón para recuperar el catálogo.
- Detén Express después de cargar los primeros seis productos. Pulsa «Cargar más» y verifica que los productos visibles sigan en pantalla. Inicia Express y pulsa «Reintentar carga de más productos».
- Con un catálogo de prueba que devuelva El Originario disponible a `priceMinor: 1500`, agrégalo dos veces y abre «Carrito». Debe haber una sola línea con cantidad 2 y Bs 30,00 tanto en la línea como en «Subtotal estimado». El servidor confirmará el subtotal al registrar el pedido.
- Usa «−» y «+», vuelve al menú y comprueba que la cantidad se conserve. «−» se deshabilita en 1 y «Quitar» en la última línea deja el carrito vacío. Intenta agregar un producto agotado y verifica que el botón esté deshabilitado. Las cantidades se conservan en memoria mientras navegas y se reinician al recargar la página.
- Abre `#/checkout` con el carrito vacío y usa «Volver al menú». Agrega un producto, abre el carrito y pulsa «Continuar a los datos de entrega». Con el seed local, el selector ofrece UDI, Univalle y UCEBOL.
- Completa el formulario y vuelve al carrito. Comprueba que conserve la cantidad y que, al regresar al checkout, los campos recuperen el borrador. Las notas son opcionales.
- Pulsa «Revisar pedido» con la universidad sin elegir, con una fecha pasada y con una fecha futura a las 22:00. Comprueba el error correspondiente en cada caso. Con datos válidos, se abre `#/revisar-pedido` con los productos y cantidades, la entrega en hora de Bolivia, el subtotal estimado y el aviso de envío aparte. Usa «Editar datos de entrega» para volver al borrador.

### Registro del pedido

Usa datos ficticios y el entorno local del primer arranque. En la pestaña Red del navegador, comprueba que abrir la revisión o volver a editar genere cero `POST /api/orders`. Un doble clic en «Registrar pedido» debe generar un solo POST.

Para comprobar el reintento, simula un fallo de red en el POST. Restablece la conexión y usa «Reintentar registro». Compara el cuerpo y la cabecera `Idempotency-Key` de ambas solicitudes en la pestaña Red. Un fallo conserva el carrito. Ante una respuesta no confirmada, el intento original queda abierto hasta que Express confirme o rechace el registro. El borrador y el intento viven en memoria durante la navegación por hashes y se pierden al recargar la página.

Tras el `201`, se vacía el carrito y se abre `#/pedido/<token>`. El seguimiento muestra el ID público, el total de comida consultado en Express, «Registrado», «Pago pendiente» y «QR de pago pendiente».

1. Pulsa «Copiar enlace privado». Cierra la sesión de prueba y abre el enlace en una ventana privada. Comprueba que siga mostrando el mismo pedido.
2. Recarga el seguimiento. En la pestaña Red debe aparecer un solo GET a la API y el pago debe seguir pendiente.
3. Sustituye el token por el ID público. Express debe responder `404` y la página debe mostrar «Pedido no encontrado».
4. Abre el enlace de nuevo con Express detenido. La consulta debe mostrar un error con «Reintentar». Vuelve a iniciar Express y comprueba que el botón recupere el pedido.

Al preparar evidencia de prueba, omite el enlace privado, el token y las capturas donde aparezcan.

## Comandos del frontend

```bash
pnpm --dir frontend lint
pnpm --dir frontend test
pnpm --dir frontend build
```
