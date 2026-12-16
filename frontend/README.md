# Frontend de Pachamole

## Arranque del catálogo

1. Sigue el [arranque desde un clon nuevo](../README.md#primer-arranque-en-local). Prepara una base PostgreSQL local descartable, aplica la migración y carga los nueve productos con `pnpm --dir backend db:seed`. [Guía de PostgreSQL y del seed](../backend/prisma/README.md).
2. Desde la raíz, ejecuta `pnpm --dir backend db:check` para comprobar la conexión a PostgreSQL. Inicia `pnpm --dir backend dev` y, en otra terminal, `pnpm --dir frontend dev --strictPort`.
3. Abre `http://localhost:5173/#/` para entrar a Inicio o `http://localhost:5173/#/menu` para ir directamente al menú. El origen es el permitido por el CORS de Express. Si el puerto está ocupado, libéralo antes de arrancar Vite.

El navegador usa `http://localhost:3000` como URL base de Express. Para cambiarla, copia `frontend/.env.example` a `frontend/.env.local` y ajusta `VITE_API_BASE_URL` sin incluir el sufijo `/api`. Vuelve a iniciar Vite después de cambiarla. Para el build, establece la variable antes de compilar. Las variables `VITE_*` son públicas.

Si el menú muestra «Ocurrió un error interno», consulta `curl -i http://localhost:3000/api/products` con Express iniciado. Un `500 INTERNAL_ERROR` viene del servidor. Comprueba que PostgreSQL esté iniciado, que `backend/.env` tenga una `DATABASE_URL` válida y que la migración se haya aplicado a la base configurada. `/api/health` solo comprueba que Express responde.

## Inicio, encabezado y menú público

`Header.tsx` de la entrega se adapta en [PublicHeader.jsx](src/public-menu/PublicHeader.jsx). `MenuPage.tsx` y `ProductModal.tsx` pasan a tarjetas, secciones y un diálogo nativo en [PublicMenu.jsx](src/public-menu/PublicMenu.jsx). React conecta la búsqueda, el detalle y las cantidades al catálogo y al carrito existentes. Al entrar al menú, React recorre automáticamente las páginas de Express y muestra todas las secciones cuando termina la carga.

Express entrega la ficha completa por UUID, incluida la descripción, el texto alternativo y la URL de la foto. Los artículos sin imagen muestran «Sin foto». El seed de prueba conserva sus nueve fichas comerciales y el comando de catálogo oficial carga las doce descripciones y fotos de Diseño. [Importación inicial](../backend/prisma/README.md#sincronizar-el-catálogo-oficial-en-postgresql-local)

Para mantener el catálogo, inicia sesión en `#/admin/pedidos` y abre **Productos**. Puedes crear un producto o editar su descripción, foto, precio y disponibilidad. Al guardar, **Ver menú en otra pestaña** abre una consulta nueva a Express con la ficha vigente. Cada archivo JPG, PNG o WebP admite hasta 2 MiB y 16 megapíxeles.

### Edición manual de recursos

- **Fondo.** En el bloque `.public-site:has(> :is(.public-home, .public-menu))::before` cambia `background-size` para ajustar la escala del SVG, `background-position` para moverlo y `opacity` para graduar su intensidad. El valor de `background-image` apunta al SVG elegido en `src/assets/background/`. [public-menu.css](src/public-menu/public-menu.css)
- **Fuentes.** Los tres bloques `@font-face` al principio del CSS apuntan a Nunito Sans normal y cursiva (200–1000) y Truculenta normal (100–900), instaladas en `src/assets/fonts/`. En `.public-site`, `--public-display` selecciona la familia de títulos y `--public-body` la del texto general. [public-menu.css](src/public-menu/public-menu.css)

El encabezado carga el logo desde `src/assets/logo_pachamole.svg` y el icono del carrito desde `src/assets/icono_carrito.svg`. El enlace del carrito muestra junto al icono el contador de artículos. [PublicHeader.jsx](src/public-menu/PublicHeader.jsx)

### Inicio y pie de página

`HomePage.tsx`, `HeroCarousel.tsx` y `Footer.tsx` de la entrega se adaptan en [public-home/](src/public-home/). Inicio y Menú comparten fondo, fuentes, catálogo y diálogo de producto. Inicio abre en `#/` y también acepta la URL sin hash o el enlace anterior `#/inicio`. El encabezado enlaza a `#/menu`, `#/entregas`, `#/nosotros` y `#/carrito`. Las reseñas de ejemplo y el aviso temporal de exámenes quedan en el prototipo.

El botón «Ver menú» abre el catálogo. El pie reutiliza el logo aprobado y el horario de referencia del MVP (11:00 a 19:00, hora de Bolivia).

### Publicidad de Inicio

1. Después de aplicar la migración de publicidad y generar el cliente Prisma, entra a **Administración → Publicidad de Inicio** (`#/admin/publicidad`).
2. Abre **Nuevo anuncio**, elige un producto del catálogo, sube un JPG, PNG o WebP de hasta 2 MiB, escribe el texto alternativo e indica la posición. Las posiciones más bajas aparecen primero.
3. Si el precio está impreso en la imagen, escríbelo en **Precio impreso en bolivianos**. Activa **Habilitar anuncio** y guarda. Si el producto se agota, sale del menú o su precio cambia y ya no coincide con el importe impreso, Express oculta el anuncio.
4. Abre **Ver Inicio en otra pestaña** y pulsa el banner. Se abre el detalle del producto vinculado con su precio y disponibilidad del catálogo. Para cambiar el arte o el producto de destino, edita el anuncio y guarda.

La pantalla empieza vacía tras aplicar la migración. Las dos imágenes originales están disponibles para subir desde [publicidad-inicio](../design-source/catalogo/publicidad-inicio/). Vincula `hero_slide_2.webp` con **El Originario**. Vincula `hero_slide_1.webp` con **Pacha al Paso** e indica **35** como precio impreso. Con el catálogo oficial a Bs 40, el anuncio del combo queda oculto hasta que el precio coincida o se reemplace el arte y su importe.

Exporta las imágenes en **1440 × 770 px** y deja margen alrededor del texto y el precio, especialmente cerca de las flechas laterales. El carrusel conserva esa proporción en móvil y escritorio. Si el archivo trae otra proporción, el arte queda completo y el espacio restante se rellena con un fondo desenfocado de la misma imagen.

Inicio muestra los anuncios en el orden en que Express devuelve las páginas de publicidad. Al pulsar un anuncio, el diálogo muestra un estado de carga si su ficha aún no ha llegado en el catálogo, con opción de reintentar si falla la consulta.

## Estadísticas administrativas

Entra a la cola de pedidos desde `#/admin/` e inicia sesión. Abre **Estadísticas** en la barra lateral o desde `#/admin/estadisticas`. **Por universidad** muestra pedidos e ingresos y **Por producto** muestra unidades e ingresos. Ambas pestañas consultan ventas con pago verificado y muestran los importes en bolivianos. El catálogo administrativo aporta nombres de productos activos e inactivos. Si falta la ficha, la fila muestra `Producto (<ID>)`.

El selector **Período del resumen** abre en **Últimos 7 días**. Cambia a **Hoy** o **Últimos 30 días** y compara ingresos, pedidos, unidades y ticket promedio con el intervalo anterior. Pulsa una barra de ingresos por día para consultar su importe. El resumen usa la fecha de verificación en el calendario boliviano. [Contrato del resumen](../docs/architecture/API_CONTRATO.md#get-apiadminanalyticssummary)

En una base de prueba con ventas verificadas, comprueba que las tablas históricas sigan disponibles al cambiar el período. Con más de 20 grupos en una pestaña, pulsa **Siguiente** y **Anterior** para recorrer las páginas. Simula errores de consulta y usa **Reintentar resumen** o **Reintentar** en las tablas. Si la sesión venció, la pantalla pide iniciar sesión de nuevo. [Contrato de analítica del #71](../docs/architecture/API_CONTRATO.md#get-apiadminanalytics)

En **Simulación de demanda**, selecciona UDI, Univalle o UCEBOL para comparar las tres series y ver las métricas de esa universidad. Usa **Hora consultada** para inspeccionar los valores de una hora. React carga el JSON estático al abrir la pestaña y Python se usa al regenerar el archivo. [Comando de exportación](../ml/README.md#exportación-para-estadísticas)

## Comprobación manual

- Abre `#/` y `#/menu` directamente y comprueba que muestran Inicio y Menú. Desde Inicio, pulsa «Ver menú», añade un producto y entra a Carrito. Vuelve a Inicio con el encabezado o el logo del pie. Comprueba que siga el contador y que Atrás y Adelante del navegador conserven la cantidad.
- Con productos en el carrito, abre `#/ruta-inexistente` en la misma pestaña. Debe aparecer «Error 404». Pulsa «Volver al inicio» y comprueba que el contador conserve la cantidad. El fragmento se resuelve en React.
- Con dos anuncios habilitados y productos disponibles, comprueba las flechas del carrusel y que cada imagen abra la ficha asignada. Cambia la posición, la imagen o el producto en Administración, guarda y vuelve a abrir Inicio. Desactiva un anuncio y revisa que desaparezca. Si una imagen falla al cargar, el carrusel la omite y «Ver menú» sigue disponible.

- Con el seed cargado, abre el menú. Después de «Cargando menú…», aparecen los nueve productos agrupados por categoría. El combo Nachos Pacha figura como «Agotado» y su botón está deshabilitado.
- Detén Express antes de abrir el menú. Debe aparecer un mensaje de error con «Reintentar». Vuelve a iniciar Express y pulsa el botón para recuperar el catálogo.
- Bloquea la segunda página de `GET /api/products` en las herramientas de red antes de abrir el menú. Comprueba que se muestra el error y que las tarjetas esperan a que el catálogo esté completo. Desbloquea la solicitud y pulsa «Reintentar». React retoma la página pendiente y muestra las secciones completas.
- Con un catálogo de prueba que devuelva El Originario disponible a `priceMinor: 1500`, agrégalo dos veces y abre «Carrito». Debe haber una sola línea con cantidad 2 y Bs 30,00 tanto en la línea como en «Subtotal estimado». El servidor confirmará el subtotal al registrar el pedido.
- Usa «−» y «+», vuelve al menú y comprueba que la cantidad se conserve. «−» se deshabilita en 1 y «Quitar» en la última línea deja el carrito vacío. Intenta agregar un producto agotado y verifica que el botón esté deshabilitado. Las cantidades se conservan en memoria mientras navegas y se reinician al recargar la página.
- Abre `#/checkout` con el carrito vacío y usa «Volver al menú». Agrega un producto, abre el carrito y pulsa «Continuar a los datos de entrega». Con el seed local, el selector ofrece UDI, Univalle y UCEBOL.
- Completa el formulario y vuelve al carrito. Comprueba que conserve la cantidad y que, al regresar al checkout, los campos recuperen el borrador. Las notas son opcionales.
- Pulsa «Revisar pedido» con la universidad sin elegir y con una fecha pasada. Comprueba el error correspondiente en cada caso. Para una fecha futura con cupo y franjas de 30 minutos, la última opción del selector es 18:30. Con datos válidos, se abre `#/revisar-pedido` con los productos y cantidades, la entrega en hora de Bolivia, el subtotal estimado y el aviso de envío aparte. Usa «Volver a editar» para recuperar el borrador.

### Registro del pedido

Usa datos ficticios y el entorno local del primer arranque. En la pestaña Red del navegador, comprueba que abrir la revisión o volver a editar genere cero `POST /api/orders`. Un doble clic en «Confirmar pedido» debe generar un solo POST.

Para comprobar el reintento, simula un fallo de red en el POST. Restablece la conexión y usa «Reintentar registro». Compara el cuerpo y la cabecera `Idempotency-Key` de ambas solicitudes en la pestaña Red. Un fallo conserva el carrito. Ante una respuesta no confirmada, el intento original queda abierto hasta que Express confirme o rechace el registro. El borrador y el intento viven en memoria durante la navegación por hashes y se pierden al recargar la página.

Tras el `201`, se vacía el carrito y se abre el pago por QR en `#/pedido/<token>`. «Ver estado de mi pedido» muestra el ID público, el total de comida consultado en Express, «Registrado» y «Pago pendiente». En desarrollo sin Storage, define `PAYMENT_QR_FILE` en `backend/.env` y usa una imagen sintética en `backend/.private/payment-qr/`. Railway usa el bucket privado configurado en Express. Actualiza la imagen en Storage y recarga el seguimiento para comprobarla. [Guía de archivos de pago](../docs/planning/ejecuciones/persistencia-archivos-pago.md#subir-o-sustituir-el-qr-autorizado)

1. Abre «Ver estado de mi pedido» y pulsa «Copiar enlace de seguimiento». Abre el enlace en una ventana privada y comprueba que muestre el mismo pedido.
2. Recarga el seguimiento. En la pestaña Red debe aparecer un GET de seguimiento y, si está disponible, un GET de la imagen del QR. El pago debe seguir pendiente.
3. Sustituye el token por el ID público. Express debe responder `404` y la página debe mostrar «Pedido no encontrado».
4. Abre el enlace de nuevo con Express detenido. La consulta debe mostrar un error con «Reintentar». Vuelve a iniciar Express y comprueba que el botón recupere el pedido.

Al preparar evidencia de prueba, omite el enlace privado, el token y las capturas donde aparezcan.

### Actualización del seguimiento y WhatsApp

«Contactar con cocina» usa `VITE_KITCHEN_WHATSAPP_NUMBER` cuando cocina tiene un número público propio. Si cocina atiende en el número general, deja esa variable vacía y define `VITE_WHATSAPP_NUMBER`. Configura los valores en `frontend/.env.local`. Usa el formato internacional con código de país (591 para Bolivia), entre 8 y 15 dígitos, sin `+`, ceros iniciales, espacios ni separadores. Si el número seleccionado es inválido o falta, Seguimiento oculta el botón. Reinicia Vite o recompila después de cambiar la configuración.

1. Abre un pedido ficticio y cambia un estado desde administración en el entorno local. En una pestaña visible, Seguimiento consulta automáticamente cada 15 segundos. Cambia de pestaña para comprobar que las consultas se pausan y se reanudan al volver. «Actualizar estado» permite consultar enseguida.
2. Simula un fallo de conexión durante la actualización. Deben conservarse ambos estados, aparecer el aviso de error y quedar disponible el botón para reintentar. Restablece la conexión y pulsa «Actualizar estado» de nuevo.
3. Con un comprobante seleccionado y red lenta, comprueba que puedes iniciar el envío aunque haya una consulta automática en curso. Durante el envío, el seguimiento espera el resultado del POST antes de volver a consultar automáticamente.
4. En móvil, pulsa «Contactar con cocina» desde Seguimiento. Con ambos números configurados, debe abrir el número propio de cocina. Deja `VITE_KITCHEN_WHATSAPP_NUMBER` vacío y reinicia Vite para probar el número general. El botón «Contactar por WhatsApp» de un pedido activo en `#/admin/pedidos` usa el teléfono de la cola autenticada y añade `591` si tiene ocho dígitos.
5. Comprueba que cada mensaje aparece como borrador y que su único dato variable es el ID público. El clic abre `wa.me` y conserva la cantidad de pedidos, el pago y la entrega.
6. Deja ambos números vacíos y reinicia Vite. El seguimiento y la actualización siguen disponibles y el botón de contacto con cocina desaparece. Repite con un número de cocina inválido y un número general válido.

### Carga del comprobante

Abre el seguimiento de un pedido de prueba registrado con pago pendiente. Usa una imagen ficticia JPG o PNG de hasta 5 MiB y comprueba que el QR indica el pago de productos y el envío se paga por separado.

1. Selecciona un archivo de otro formato o de más de 5 MiB. Aparece un error al seleccionarlo y el botón queda deshabilitado. Si una imagen aparenta ser JPG o PNG pero el contenido es inválido, Express devuelve el error y el formulario conserva el archivo.
2. Selecciona una imagen válida y pulsa «Enviar comprobante» dos veces seguidas. En la pestaña Red comprueba un solo POST y una respuesta `201`. Aparece la confirmación con «Pago en revisión».
3. Abre el seguimiento o recarga la página. Comprueba que aparezca «Recibimos tu comprobante. Estamos verificando el pago.» y que desaparezca el formulario.
4. Para probar un fallo de red, bloquea la respuesta al POST. El frontend consulta el estado antes de mostrar la opción de reintentar. Si Express confirma «Pago en revisión», el seguimiento muestra la recepción y quita el formulario. Si el pago sigue pendiente, puedes reintentar con el archivo seleccionado.
5. Con el formulario abierto, cancela el pedido ficticio desde administración o prepara ese cambio en la base local descartable. Intenta subir la imagen. Tras el `409`, debe salir un GET que muestre «Cancelado» y desaparezca el formulario.

## Comandos del frontend

```bash
pnpm --dir frontend lint
pnpm --dir frontend test
pnpm --dir frontend build
```
