# Contrato API v1 — para revisión humana

La versión identifica el documento. Las rutas conservan el prefijo `/api` y usan el manejo de errores de #17. Cada sección indica el estado de su ruta. Todos los importes con sufijo `Minor` se expresan como enteros en centavos de boliviano. [#18 / F1-05](https://github.com/maycol18ap/Pachamole/issues/18).

## GET /api/products

**Implementado en F2-01 (PR #25).** React consume esta ruta para el menú público.

**Acceso.** Público, sin sesión. **Entrada.** Sin cuerpo. Query opcional `limit` (entero de 1 a 100, por defecto 50) y `offset` (entero de 0 a `Number.MAX_SAFE_INTEGER`, por defecto 0). Cada parámetro, si se envía, admite un único valor compuesto solo por dígitos decimales. Los valores inválidos devuelven `422 VALIDATION_ERROR`, con el campo y el mensaje en `error.details`, antes de consultar PostgreSQL.

**Respuesta.** `200 OK` con `products` y `nextOffset` (`offset + limit` cuando hay otra página o `null` al llegar al final). Express consulta PostgreSQL y devuelve solo productos activos, también cuando están agotados. El orden se aplica antes de paginar. Agrupa por slug de categoría y ordena cada grupo por precio ascendente. Los empates se resuelven por nombre y UUID. Cada producto incluye `productId` (UUID), `name`, `category` (`slug` y `name`), `priceMinor` (entero no negativo en centavos de boliviano), `available` (booleano), `description`, `imageAlt` e `imageUrl`. Los tres últimos campos admiten `null`. `imageUrl` es una ruta relativa al origen de Express. El catálogo JSON se revalida al volver a consultarlo. Un fallo inesperado devuelve `500 INTERNAL_ERROR` con el formato común.

Ejemplo de contrato para un catálogo de dos productos. Ambos UUID y precios provienen del seed ficticio de #16.

```http
GET /api/products?limit=50&offset=0
Accept: application/json
```

```json
{
  "products": [
    {
      "productId": "dd69a7ac-1fe0-4ae6-882b-19c0028c2272",
      "name": "Nachos Pacha (Combo)",
      "category": { "slug": "combos", "name": "Combos" },
      "priceMinor": 3500,
      "available": false,
      "description": null,
      "imageAlt": null,
      "imageUrl": null
    },
    {
      "productId": "8507c03c-a41e-4451-b32a-21821d56b728",
      "name": "El Originario",
      "category": { "slug": "snacks", "name": "Snacks" },
      "priceMinor": 1400,
      "available": true,
      "description": null,
      "imageAlt": null,
      "imageUrl": null
    }
  ],
  "nextOffset": null
}
```

Catálogo o página vacía (`200`).

```json
{"products":[],"nextOffset":null}
```

Error del catálogo (`500`, mismo payload genérico de #17).

```json
{"error":{"code":"INTERNAL_ERROR","message":"Ocurrió un error interno."}}
```

React recorre las páginas del catálogo al abrir el menú y espera a que termine la carga para mostrar las secciones. Comprueba `response.ok` antes de leer `products` y usa `error.message` cuando recibe un error JSON. Si falla la red o no puede leer la respuesta, muestra un mensaje local y ofrece reintento. En la primera página, `products: []` muestra el estado vacío. Para cada fila, usa `productId` como clave y como referencia del carrito. Formatea `priceMinor / 100` con `Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" })`. Así, El Originario muestra Bs 14,00 y permite agregar. El combo muestra Bs 35,00 y «Agotado», con el botón de agregar deshabilitado. La disponibilidad se vuelve a comprobar en Express al registrar el pedido.

## GET /api/products/:productId/photo/:version

Sirve el WebP público de catálogo asociado al UUID y a la versión entregados en `imageUrl`. Una solicitud por la versión vigente devuelve `200 image/webp` con `Cache-Control: public, max-age=3600`. Si falta el archivo o la versión ya cambió, devuelve `404 NOT_FOUND`. Esta ruta publica fotos del catálogo, incluidas las de fichas que pueden estar ocultas del listado. Las imágenes de comprobantes conservan sus rutas privadas.

## GET /api/home-banners

Lista los anuncios de Inicio por `position` ascendente y UUID como desempate. Acepta `limit` de 1 a 100 y `offset` no negativo. Devuelve `{ banners, nextOffset }`. Cada banner incluye `bannerId`, `productId`, `imageAlt`, `imageUrl` y `expectedPriceMinor` (centavos o `null`). Solo aparecen banners habilitados con producto visible y disponible. Si se registró un precio impreso, debe coincidir con el precio actual. Una página puede quedar vacía por ese filtro. El cliente sigue consultando hasta que `nextOffset` sea `null` y resuelve el destino con el catálogo público por UUID.

`GET /api/home-banners/:bannerId/image/:version` entrega WebP para un banner que cumple las mismas condiciones. La versión cambia al reemplazar la imagen. La lista y las imágenes públicas requieren revalidación de caché. La ruta de imagen devuelve 404 para versiones anteriores y anuncios ocultos.

## GET /api/home-exam-notice

Devuelve únicamente `{ "visible": false }` o `{ "visible": true }` con `Cache-Control: no-store`. El aviso empieza oculto. Inicio consulta el estado al abrirse y usa el texto y las mascotas incluidos en React.

## GET /api/health

**Implementado y montado.** Acceso público. Entrada sin parámetros ni cuerpo. Respuesta `200 OK` con `status: "ok"`, `service: "pachamole-api"` y `timestamp` en UTC. Mide la disponibilidad HTTP de Express.

```json
{"status":"ok","service":"pachamole-api","timestamp":"2026-11-27T04:55:00.000Z"}
```

### Ejemplos HTTP ejecutables

Desde la raíz, con las dependencias instaladas mediante `pnpm install --frozen-lockfile`, inicia Express en una terminal.

```bash
PORT=3000 pnpm --dir backend start
```

En otra terminal, ejecuta estas sondas. El POST malformado usa una ruta inexistente para comprobar que el parser responde antes del `404`. La última llamada verifica que el servidor sigue disponible.

```bash
curl -sS -i http://localhost:3000/api/health
curl -sS -i http://localhost:3000/api/no-existe
curl -sS -i -H 'Content-Type: application/json' --data-binary '{"items":' \
  http://localhost:3000/api/no-existe
curl -sS -i http://localhost:3000/api/health
```

Resultados esperados en orden. `200`, `404 NOT_FOUND`, `400 INVALID_JSON` y `200`. Para reproducir también `422`, el límite de cuerpo al byte y el `500` genérico, ejecuta `pnpm --dir backend exec node --test test/validation.test.js`. La suite monta `POST /api/test/orders` y `GET /api/test/failure` en una instancia de prueba. El arranque normal devuelve `404` JSON para las rutas aún sin implementar.

## Errores JSON comunes

**Implementados por #17.** El parser de Express admite hasta **100 KiB (102 400 bytes)** de JSON. Las rutas con validación de campos usan el mismo objeto `error`. En `422`, `details` contiene `field` y `message` por campo inválido. Las respuestas excluyen trazas, mensajes internos y valores recibidos.

| HTTP | Código | Cuándo aplica |
| --- | --- | --- |
| `400` | `INVALID_JSON` | Sintaxis JSON inválida. |
| `400` | `INVALID_BODY` | Lectura del cuerpo interrumpida o tamaño declarado inválido. |
| `404` | `NOT_FOUND` | Ruta inexistente bajo `/api`. Mensaje «Ruta no encontrada.». |
| `413` | `PAYLOAD_TOO_LARGE` | El JSON supera el límite antes de validar campos. |
| `415` | `UNSUPPORTED_ENCODING` | Codificación del cuerpo incompatible. |
| `422` | `VALIDATION_ERROR` | La entrada incumple las reglas de una ruta con validador, por ejemplo, `null` cuando se espera un objeto. |
| `500` | `INTERNAL_ERROR` | Fallo inesperado. Mensaje «Ocurrió un error interno.». |

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Revisa los campos indicados.",
    "details": [
      { "field": "items[0].quantity", "message": "Debe ser un entero mayor que cero." }
    ]
  }
}
```

El registro de pedidos usa el mismo formato para `409 CONFLICT` y `429 RATE_LIMITED`. Las rutas previstas usarán también `401 UNAUTHORIZED` (sesión ausente o credenciales inválidas), `403 FORBIDDEN` (permiso insuficiente o protección CSRF) y `404 NOT_FOUND` (recurso inexistente o token inválido). Los adjuntos tienen su propio límite y usarán `413 PAYLOAD_TOO_LARGE` al excederlo y `415 UNSUPPORTED_MEDIA_TYPE` para tipos inadmisibles.

## GET /api/universities

**Implementado en F3-02 para el checkout.** Acceso público. Entrada sin parámetros ni cuerpo. Express lee PostgreSQL y responde `200 OK` con los destinos cargados, en el orden UDI, Univalle y UCEBOL. Si faltan filas, la lista solo incluye las disponibles y puede estar vacía. El `universityId` público es el slug que Express usará para resolver el UUID interno al registrar el pedido. Un fallo de lectura devuelve `500 INTERNAL_ERROR` con el formato común.

```json
{"universities":[{"universityId":"udi","name":"UDI"},{"universityId":"univalle","name":"Univalle"},{"universityId":"ucebol","name":"UCEBOL"}]}
```

En `#/checkout`, React limita la selección a los destinos recibidos. La integración de la fecha y hora con la disponibilidad del backend se describe en [la consulta de franjas](#get-apislotsdateyyyy-mm-dd).

## POST /api/orders

**Implementado en F3-03 (#29) y ampliado en F5-02 (#53).** Acceso público sin cuenta. Entrada `application/json` y cabecera obligatoria `Idempotency-Key` con un UUID v4 aleatorio por intento. React puede generarla con `crypto.randomUUID()` y reutilizarla al reenviar el mismo intento. Después de validar y normalizar la entrada, Express comprueba la idempotencia antes de evaluar nuevamente el horario, la anticipación, el catálogo o el cupo.

El registro admite hasta 30 solicitudes por minuto por IP en cada proceso. Al superar el límite devuelve `429 RATE_LIMITED` y `Retry-After`. En un despliegue con proxy o varias instancias, el límite requiere configuración de IP de confianza y coordinación en la capa de entrada.

```http
POST /api/orders
Content-Type: application/json
Idempotency-Key: d5f776a8-d3d6-4ca2-8904-372ea49083cf

{
  "customer": { "name": "Ejemplo", "phone": "70000000" },
  "universityId": "udi",
  "deliveryReference": "Puerta principal",
  "notes": "Sin picante",
  "requestedFor": "2026-12-05T12:30:00-04:00",
  "items": [{ "productId": "8507c03c-a41e-4451-b32a-21821d56b728", "quantity": 2 }]
}
```

| Campo | Reglas de entrada |
| --- | --- |
| `customer` | Objeto requerido. `name` es texto no vacío de hasta 100 caracteres. `phone` es una cadena de ocho dígitos. |
| `universityId` | Uno de `udi`, `univalle`, `ucebol`. El destino debe estar cargado en PostgreSQL. |
| `deliveryReference`, `notes` | Referencia no vacía de hasta 200 caracteres. Observaciones opcionales de hasta 500 caracteres. |
| `requestedFor` | Fecha futura válida con hora, segundos y `Z` o desfase explícito. Express normaliza el instante a milisegundos. Debe coincidir con el inicio de una franja de sábado o domingo en `America/La_Paz` y cumplir la anticipación mínima. Usa el valor devuelto por [la consulta de franjas](#get-apislotsdateyyyy-mm-dd). |
| `items` | Lista no vacía. Cada `productId` es el UUID devuelto por el catálogo y cada `quantity` es un entero seguro mayor que cero. Express consolida UUID repetidos y valida los límites de cantidades e importes antes de persistir. |

La ruta exige UUID en los ítems y consulta que el producto esté activo y disponible. El catálogo representa disponibilidad con un booleano. Cada pedido ocupa un cupo global, independientemente de la universidad, la cantidad de ítems y el estado de pago.

**Respuesta.** `201 Created` y `Cache-Control: no-store` al registrar el pedido. El ejemplo usa dos unidades de El Originario a 1400 centavos según el catálogo de prueba. Express toma precio y disponibilidad de la BD, ignora importes y estados enviados por el cliente y guarda el precio por ítem. El QR cubre solo `foodTotalMinor`. El envío se coordina y paga aparte (aprox. Bs 5–10). El registro se completa aunque el cliente nunca abra WhatsApp.

```json
{
  "publicId": "PM-0A1B2C3D4E5F678901",
  "trackingToken": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "orderStatus": "pending",
  "paymentStatus": "pending",
  "foodTotalMinor": 2800
}
```

El token mostrado es ficticio. Express confirma el cupo en la misma transacción serializable que guarda el pedido, los ítems, el pago inicial, la auditoría y la idempotencia. Si dos claves distintas compiten por el último cupo, una sola confirma el registro. El registro mantiene `orderStatus: pending` y `paymentStatus: pending`. Las transiciones posteriores siguen las reglas administrativas del #52.

El hash de la clave es único. La clave y la huella del cuerpo normalizado permiten repetir el `201` y el cuerpo originales aunque cambien el catálogo, los estados o el horario, o se llene la franja. La respuesta original que conserva el token queda en un registro privado. [Modelo de datos e idempotencia](MODELO_DATOS_ESTADOS.md#compatibilidad-con-idempotencia).

| HTTP | Código | Cuándo aplica |
| --- | --- | --- |
| `422` | `VALIDATION_ERROR` | Campo o clave inválidos. Para `requestedFor` incluye fecha sin zona explícita, no futura, en un día de cierre, fuera del horario, fuera de la cuadrícula de franjas o sin la anticipación requerida. |
| `409` | `CONFLICT` | Franja válida sin cupo, producto inexistente, inactivo o agotado, o uso de una clave existente con otra huella. El mensaje público identifica el motivo. |

## GET /api/orders/track/:token

**Implementado en F3-05 (#31).** Acceso mediante token opaco privado. Entrada solo en el path, con 32 bytes generados por azar criptográfico y codificados en base64url sin relleno. Express busca por el hash SHA-256 del token. El ID público sirve para coordinación. El token se excluye de registros, trazas y texto de WhatsApp. Las respuestas de seguimiento llevan `Cache-Control: no-store`.

El seguimiento admite 120 consultas por minuto por IP en cada proceso. Al superar el límite devuelve `429 RATE_LIMITED` y `Retry-After`. Al desplegar, configura los registros del proxy para omitir o redactar el token de la ruta.

**Respuesta.** `200 OK` con los campos mínimos de la consulta actual. Tanto un token inválido o desconocido como usar el ID público en su lugar devuelven `404 NOT_FOUND` con el mismo mensaje genérico («Pedido no encontrado.»). La respuesta de éxito excluye contacto, referencia de entrega, comprobantes y datos bancarios.

```json
{"publicId":"PM-DEMO-001","orderStatus":"pending","paymentStatus":"under_review","foodTotalMinor":2800}
```

Desde F3-06 (#32), React abre `#/pedido/<token>` con el token del `201`. Al entrar o recargar consulta este GET y muestra el total de comida y los dos estados devueltos por Express. La pantalla permite copiar el enlace privado. Si el pedido y el pago están en `pending`, el total es mayor que cero y hay una imagen configurada, el GET incluye `paymentQrAvailable: true`.

## GET /api/orders/track/:token/payment-qr

Sirve la imagen del QR de cobro estático de monto abierto al presentar un token válido de un pedido con `orderStatus: pending`, `paymentStatus: pending` y `foodTotalMinor` mayor que cero. Devuelve `200 image/png` con `Cache-Control: no-store`. Si el token es inválido, el pedido ya no admite el pago o la imagen no está disponible, devuelve `404 NOT_FOUND`. La ruta admite 120 consultas por minuto por IP y por proceso.

Express lee la imagen privada desde Supabase Storage en cada consulta autorizada. Admite JPEG o PNG de una sola página, hasta 2 MiB y 16 millones de píxeles, y entrega el contenido como PNG. React muestra el total de productos para que el cliente lo ingrese en el banco. El envío se coordina y se paga por separado. [Configurar y sustituir el QR](../planning/ejecuciones/persistencia-archivos-pago.md#subir-o-sustituir-el-qr-autorizado).

## POST /api/orders/track/:token/receipt

**Implementado en F4-02 (#43).** Acceso por el mismo token privado. Límite de 10 solicitudes por minuto por IP y por proceso. Al superarlo devuelve `429 RATE_LIMITED` con `Retry-After`.

**Entrada.** `multipart/form-data` con exactamente un archivo en `receipt`. Se aceptan JPG y PNG de hasta 5 MiB (5 242 880 bytes) y 16 millones de píxeles. Express decodifica la imagen y determina el formato a partir del contenido. El pedido debe estar en `pending` y el pago en `pending` o `under_review`.

| HTTP | Código | Cuándo aplica |
| --- | --- | --- |
| `404` | `NOT_FOUND` | Token inválido o desconocido. |
| `409` | `CONFLICT` | El estado impide adjuntar o cambió durante la operación. Si la verificación o la cancelación se confirma primero, se conserva ese estado y la subida no registra un comprobante ni un evento `receipt_uploaded`. Express intenta retirar el objeto tras comprobar su referencia. |
| `413` | `PAYLOAD_TOO_LARGE` | El archivo supera 5 MiB. |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | El cuerpo no es multipart o el contenido no es un JPG o PNG válido dentro del límite de píxeles. |
| `422` | `VALIDATION_ERROR` | Falta el archivo o el formulario multipart incumple el contrato. |
| `503` | `MEDIA_STORAGE_UNAVAILABLE` | Storage está indisponible o rechaza la escritura. Se conservan el estado, los registros de comprobantes y la auditoría previos. |

**Respuesta.** `201 Created` con `Cache-Control: no-store` y un cuerpo como `{"publicId":"PM-DEMO-001","orderStatus":"pending","paymentStatus":"under_review"}`. La primera subida válida cambia el pago a `under_review`. Una subida posterior admitida conserva ese estado y crea otro adjunto. Express guarda los metadatos, la asociación al pago y la auditoría en una transacción. La verificación bancaria corresponde a administración.

Express guarda el archivo privado en Supabase Storage antes de iniciar la transacción. La clave almacenada en `Receipt.storageKey` sigue siendo un UUID que solo usa el backend. Los resultados de commit inciertos o las compensaciones fallidas se revisan con el procedimiento de reconciliación. [Transición y reconciliación](../planning/ejecuciones/persistencia-archivos-pago.md#diagnosticar-y-recuperar-comprobantes-anteriores).

## Reseñas de pedidos entregados

- `POST /api/orders/track/:token/review` usa el token de seguimiento. Acepta un objeto JSON con `rating` (entero de 1 a 5), `comment` (texto de 1 a 500 unidades UTF-16) y `authorName` (firma pública opcional de hasta 40 unidades UTF-16 en una sola línea). Se rechazan el Unicode malformado y los controles bidireccionales en ambos textos. Express recorta la firma y guarda la reseña como anónima si se omite el campo o queda vacío. La primera reseña queda `pending` y devuelve `201` con `{"reviewSubmitted":true}`. Los reintentos válidos devuelven `200` con el mismo cuerpo y conservan la primera reseña.
- El POST comprueba el límite y luego devuelve `404 NOT_FOUND` si el token es inválido o desconocido, o `409 CONFLICT` si el pedido aún no está entregado. Para un pedido entregado, devuelve `400 INVALID_JSON` si el JSON está malformado, `413 PAYLOAD_TOO_LARGE` si supera 100 KiB y `422 VALIDATION_ERROR` si el objeto o sus campos son inválidos. También aplican los errores de codificación del parser JSON.
- `GET /api/orders/track/:token` añade `reviewSubmitted: true` cuando un pedido entregado ya tiene reseña, incluso si sigue pendiente o fue ocultada.
- `GET /api/reviews` devuelve `{ "reviews": [...] }` con las seis reseñas publicadas más recientes por fecha de envío. Cada elemento incluye `rating`, `comment` y `authorName` cuando el cliente eligió una firma. El nombre del pedido es de uso interno.
- `GET /api/admin/reviews?status=pending&limit=20&offset=0` requiere sesión administrativa y lista `{reviews, nextOffset}`. Admite `pending`, `published` u `hidden`. Si se omite el filtro, incluye todos los estados. Cada fila contiene `rating`, `comment`, `authorName` (o `null`), `orderId`, `status` y `createdAt`.
- `PATCH /api/admin/reviews/:orderId` exige sesión administrativa y origen permitido. Acepta solo `{"status":"published"}` o `{"status":"hidden"}` y devuelve `200` con el estado guardado, o `404` si falta la reseña.

Las respuestas de las operaciones de reseñas incluyen `Cache-Control: no-store`, también en errores de validación, del parser y del limitador. El POST admite 10 solicitudes y el GET público 120 por minuto, por IP y proceso. El límite devuelve `429 RATE_LIMITED` con `Retry-After`.

Express usa la IP de la conexión para limitar solicitudes. Si Railway conecta a Express mediante un proxy con una IP compartida, sus clientes comparten cupo. Antes de confiar en IP reenviadas, verificar en staging que el proxy controlado por Railway fija o sanea la cabecera utilizada y que ningún camino de acceso alternativo permite suministrarla desde el cliente.

Para la prueba de integración, apunta `PACHAMOLE_REVIEWS_TEST_DATABASE_URL` a una base local descartable llamada `pachamole_test_resenas` con el esquema aplicado. Ejecuta `pnpm --dir backend exec node --test test/reviews.test.js`.

## Estados independientes

| Campo | Valores |
| --- | --- |
| `orderStatus` | `pending`, `scheduled`, `preparing`, `ready`, `on_the_way`, `delivered`, `cancelled` |
| `paymentStatus` | `pending`, `under_review`, `issue`, `verified`, `refund_pending` |

Confirmar el abono en banca cambia el pago. Pasar a `scheduled` o `preparing` exige que el pago esté `verified` y una acción distinta sobre el pedido. Una incidencia puede reabrirse para revisión. Administración cancela con motivo y conserva el historial. Si hubo abono verificado o se confirma uno posterior para un pedido cancelado, el pago queda en `refund_pending` para resolución manual. [Matrices de estados](MODELO_DATOS_ESTADOS.md#matriz-de-estados-del-pedido).

## Endpoints de administración

**Sesión implementada en F4-01.** Express emite la cookie `pachamole_admin_session` con `HttpOnly`, `SameSite=Lax`, `Path=/api/admin` y alcance exclusivo del host. Usa `Secure` en HTTPS. La cookie tiene una duración máxima de 12 horas. En PostgreSQL la sesión vence al cumplirse 12 horas desde el login o 1 hora desde la última actividad registrada. La guarda exige una sesión vigente y un administrador activo. Una consulta, incluido el polling, deja intacto el vencimiento. El servidor renueva la inactividad solo cuando una acción del panel registra actividad de forma explícita. Las respuestas administrativas llevan `Cache-Control: no-store`.

Login, logout y solicitudes administrativas que cambian estado exigen un encabezado `Origin` que coincida exactamente con `ADMIN_ORIGIN` (esquema, host y puerto). Si falta, difiere o no hay origen configurado, devuelven `403 ADMIN_ORIGIN_FORBIDDEN`. CORS permite credenciales para el origen configurado. En llamadas desde otro origen del mismo sitio, el navegador debe usar `credentials: "include"`.

En las rutas de pedidos admin, `:id` es el UUID interno que entrega la cola. Los cambios de pago y pedido guardan el actor de la sesión, la fecha, los estados de origen y destino y el motivo cuando corresponde.

### POST /api/admin/login y POST /api/admin/logout

| Ruta implementada | Acceso y entrada | Respuesta |
| --- | --- | --- |
| `POST /api/admin/login` · F4-01 | JSON con `username` y `password` como textos. El usuario admite hasta 128 caracteres de entrada, se recorta y convierte a minúsculas. El resultado debe tener de 3 a 64 caracteres de `a-z`, `0-9`, punto, guion o guion bajo y empezar con letra o número. La contraseña admite de 1 a 1024 bytes UTF-8. | `200` con `Set-Cookie` y `{"authenticated":true}`. Campos inválidos devuelven `422 VALIDATION_ERROR`. Una cuenta inexistente o inactiva o una contraseña incorrecta devuelven el mismo `401 ADMIN_LOGIN_FAILED` con el mensaje «Credenciales inválidas.». |
| `POST /api/admin/logout` · F4-01 | Cookie de sesión vigente y origen permitido. Sin cuerpo. | `204 No Content` tras revocar la sesión en PostgreSQL y expirar la cookie con el mismo alcance. La sesión ausente, inválida, vencida o revocada y la de un admin inactivo devuelven `401 ADMIN_SESSION_REQUIRED`. |

Login admite 30 solicitudes por IP con origen permitido y 5 intentos con campos válidos por nombre de usuario normalizado. Logout admite 20 solicitudes por sesión autenticada. Cada ventana dura 15 minutos y comienza con la primera solicitud del cupo correspondiente. Al agotarlo, la API devuelve `429 RATE_LIMITED` con `Retry-After` en segundos. La creación de cuentas se realiza desde una terminal privada. [Configuración, alta y verificación](../../backend/prisma/README.md#autenticación-administrativa).

### GET /api/admin/orders

**Implementado en F4-04 (#45).** Requiere sesión administrativa vigente. Entrada sin cuerpo. La query admite `view=active|history` (por defecto `active`), `orderStatus` y `paymentStatus` con los valores de la tabla de estados, `limit` de 1 a 100 (por defecto 50) y `offset` de 0 a `Number.MAX_SAFE_INTEGER` (por defecto 0). Cada parámetro admite un solo valor. Los estados se combinan con la vista. Parámetros inválidos devuelven `422 VALIDATION_ERROR`.

- `active` lista los pedidos en `pending`, `scheduled`, `preparing`, `ready` y `on_the_way` por `requestedFor` ascendente, luego por fecha de registro ascendente y UUID ascendente.
- `history` lista los pedidos en `delivered` o `cancelled`. Ubica primero los pagos `issue` y `refund_pending` como un grupo, antes de aplicar la paginación. Dentro de cada grupo ordena por fecha de registro descendente y UUID ascendente.

La respuesta `200 OK` contiene `orders`, `nextOffset` y `attentionCount`. `nextOffset` es `offset + limit` si existe otra página y `null` al final. `attentionCount` cuenta todos los pedidos con pago en `issue` o `refund_pending`, también si la vista, los filtros o el desplazamiento dejan la página vacía. Los adjuntos se ordenan por fecha de subida descendente y UUID ascendente. `notes` puede ser `null`. `delivery` es `null` hasta elegir un método. Luego contiene `method` y `coordinationNotes`. Si un pedido carece de registro de pago, `paymentStatus` es `null` y `receipts` es una lista vacía.

El panel en `#/admin/pedidos` envía las solicitudes con `credentials: "include"`. Permite elegir vista, filtrar por ambos estados, paginar y abrir el adjunto más reciente. El aviso global ofrece accesos a reembolsos en historial e incidencias en ambas vistas. Ante un `401` el panel quita los pedidos y la imagen de pantalla y pide iniciar sesión.

Desde el panel, administración coteja el abono en banca e ingresa el importe y la referencia si está disponible. La verificación usa `/payment`. Iniciar preparación y marcar listo son acciones distintas en `/status`. Para un pedido listo, **Coordinar entrega** guarda el método en `/delivery` y mantiene el pedido en **Listo**. **Despachar** se habilita con un método guardado y **Marcar entregado**, cuando el pedido está en camino.

Cada confirmación actualiza la tarjeta con los campos devueltos por Express. Los rechazos muestran el error y conservan la tarjeta previa. **Actualizar pedidos**, cambiar de vista, filtrar o paginar vuelve a aplicar la consulta a los estados vigentes. Los avisos de pedidos nuevos actualizan la consulta actual y conservan los datos visibles mientras llega la respuesta. Los pedidos entregados aparecen en Historial.

```json
{
  "orders": [
    {
      "id": "2e1bf734-304c-4b59-9648-93276c3f03b7",
      "publicId": "PM-DEMO-001",
      "customer": { "name": "Ejemplo", "phone": "70000000" },
      "universityId": "udi",
      "deliveryReference": "Puerta principal",
      "notes": "Sin picante",
      "requestedFor": "2026-12-04T16:30:00.000Z",
      "orderStatus": "pending",
      "paymentStatus": "under_review",
      "foodTotalMinor": 2800,
      "delivery": { "method": "external", "coordinationNotes": null },
      "items": [{ "productId": "8507c03c-a41e-4451-b32a-21821d56b728", "name": "El Originario", "quantity": 2, "unitPriceMinor": 1400, "lineTotalMinor": 2800 }],
      "receipts": [{ "receiptId": "dc4360b6-b801-497e-935d-6b8c7a792165", "contentType": "image/png", "sizeBytes": 24576 }]
    }
  ],
  "nextOffset": null,
  "attentionCount": 3
}
```

### GET /api/admin/orders/events

Canal SSE con `Content-Type: text/event-stream` y sesión administrativa obligatoria. Si la sesión no es válida al abrir, Express responde `401 ADMIN_SESSION_REQUIRED`. El canal admite 20 conexiones por proceso y devuelve `503 ADMIN_ORDER_EVENTS_BUSY` con `Retry-After: 5` al llegar al límite.

- `orders-changed`, con `data: {}`, avisa después de que PostgreSQL confirma un pedido nuevo. Un reintento idempotente o una transacción fallida no emite avisos. El panel usa el GET de pedidos para recuperar los datos con los permisos y filtros vigentes.
- El servidor comprueba la sesión cada 15 segundos sin extenderla. Envía un comentario como latido. Si la sesión deja de ser válida, envía `session-ended` con `data: {}` y cierra la conexión.
- El panel consulta el listado al conectar y reconectar. Mientras el flujo esté interrumpido, consulta cada cinco segundos con la pestaña visible. El despliegue de una sola réplica distribuye avisos dentro del proceso de Express. El flujo no conserva eventos anteriores.

### GET /api/admin/orders/:id/receipts/:receiptId

**Implementado en F4-04 (#45).** Requiere sesión administrativa vigente. Entrada con ambos UUID en el path, sin cuerpo. Express comprueba que el comprobante pertenece al pedido antes de consultar Supabase Storage.

La respuesta `200 OK` incluye el archivo con `Content-Disposition: inline`, `Cache-Control: no-store` y `Content-Type: image/jpeg` o `image/png`. Una sesión ausente, inválida, vencida, revocada o de un admin inactivo devuelve `401 ADMIN_SESSION_REQUIRED`. Un pedido inexistente, un UUID inválido, un comprobante inexistente o de otro pedido y un archivo ausente devuelven el mismo `404 NOT_FOUND` con el mensaje «Comprobante no encontrado.». Un fallo de acceso a Storage devuelve `503 MEDIA_STORAGE_UNAVAILABLE`.

### PATCH /api/admin/orders/:id/payment

**Implementado en F4-05 (#46).** Requiere sesión administrativa vigente y el `Origin` configurado. Recibe un objeto `application/json` de hasta 100 KiB. El actor se obtiene de la sesión. Se considera abierto un pedido cuyo estado difiere de `cancelled` y `delivered`.

| `paymentStatus` solicitado | Condición | Campos de entrada |
| --- | --- | --- |
| `verified` | Pedido abierto con pago `under_review` o `issue`. Un admin identificó y cotejó el abono en banca. | `creditedAmountMinor` y `bankReference` cuando esté disponible. |
| `issue` | Pedido abierto con pago `under_review`. | `reason` describe la incidencia. |
| `under_review` | Pedido abierto con pago `issue`. | `reason` describe la reapertura. |
| `refund_pending` | Pedido `cancelled` con pago `pending`, `under_review` o `issue`. Un admin confirmó un abono para ese pedido. | `creditedAmountMinor`, `reason` y `bankReference` cuando esté disponible. |

`creditedAmountMinor` admite enteros de 0 a 2 147 483 647 y debe igualar el total de comida guardado en el pedido. `reason` admite de 1 a 500 caracteres y `bankReference`, de 1 a 120. Ambos se recortan, deben contener texto y excluyen caracteres de control. Una referencia ausente puede omitirse o enviarse como `null`. La comparación de referencias conserva mayúsculas y minúsculas. PostgreSQL reserva cada referencia informada para un solo pedido, también cuando su pago pasa a `refund_pending`. Cuando falta la referencia, el admin debe identificar el movimiento y descartar una asignación previa en banca.

**Respuesta.** `200 OK` con `publicId`, `orderStatus` y `paymentStatus`. El pedido conserva su estado. Una confirmación repetida en el mismo estado de destino con el mismo monto y referencia conserva los datos y la auditoría originales. Cada transición efectiva guarda el pago y su evento en la misma transacción. Al confirmar un abono, quedan registrados el monto, la referencia disponible, el actor y la fecha.

```json
{"paymentStatus":"verified","creditedAmountMinor":2800,"bankReference":"DEMO-ABONO-001"}
```

```json
{"publicId":"PM-DEMO-001","orderStatus":"pending","paymentStatus":"verified"}
```

Un UUID inválido, un pedido inexistente o uno que carece de pago devuelven `404 NOT_FOUND`. Campos inválidos devuelven `422 VALIDATION_ERROR`. Un importe válido que difiere del total de comida, una referencia asignada a otro pedido o una transición incompatible devuelven `409 CONFLICT`. Las solicitudes con origen permitido y sin sesión vigente devuelven `401 ADMIN_SESSION_REQUIRED`. Un origen ausente o distinto devuelve `403 ADMIN_ORIGIN_FORBIDDEN`.

### PATCH /api/admin/orders/:id/status

**Cancelación implementada en F4-06 (#47) y flujo de cocina y entrega en F5-01 (#52).** Usa la misma sesión administrativa, comprobación de origen y límite de JSON que los cambios de pago. El cuerpo incluye `orderStatus` y, para cancelar, un `reason` obligatorio de 1 a 500 caracteres con las mismas reglas de texto que en `/payment`. Los campos `method` y `deliveryMethod` devuelven `422 VALIDATION_ERROR`. La selección del método corresponde al #54.

| Estado vigente | `orderStatus` solicitado | Requisito |
| --- | --- | --- |
| `pending` | `scheduled` | Pago `verified` y `requestedFor` posterior al instante de la validación. |
| `pending`, `scheduled` | `preparing` | Pago `verified`. Se puede iniciar antes, en el momento o después de `requestedFor`. |
| `preparing` | `ready` | Acción administrativa al terminar la preparación. |
| `ready` | `on_the_way` | El pedido ya tiene una fila `Delivery` con método `walking` o `external`. |
| `on_the_way` | `delivered` | Acción administrativa al confirmar la entrega. |
| `pending`, `scheduled`, `preparing`, `ready`, `on_the_way` | `cancelled` | Motivo obligatorio. |

Todas las transiciones requieren una solicitud administrativa. Verificar el pago conserva el estado del pedido, incluso al repetir la misma verificación después de programarlo. El #53 verifica [las franjas](#get-apislotsdateyyyy-mm-dd) al registrar un pedido.

Un requisito incumplido, una repetición, un salto de estado o cualquier cambio desde `delivered` o `cancelled` devuelve `409 CONFLICT`. Si falta la entrega al despachar, el pedido sigue `ready` y la entrega debe registrarse por separado. UUID inválidos o pedidos inexistentes devuelven `404 NOT_FOUND`. Campos inválidos devuelven `422 VALIDATION_ERROR`.

**Respuesta.** `200 OK` con `publicId`, `orderStatus` y `paymentStatus`.

```json
{"publicId":"PM-DEMO-001","orderStatus":"preparing","paymentStatus":"verified"}
```

Al cancelar con un cuerpo como `{"orderStatus":"cancelled","reason":"Incidencia de operación"}`, el pedido sale de activos y permanece en historial con sus comprobantes y auditoría. Si el pago estaba `verified`, pasa a `refund_pending` en la misma transacción, conserva la evidencia y suma al aviso de atención. Administración gestiona el reembolso manualmente. Los demás estados de pago se conservan, incluido `issue`, que sigue contando en el aviso. Si el pedido carece de pago, `paymentStatus` es `null`.

Express valida el estado vigente y guarda el cambio y su evento en una transacción. El evento `order_status_changed` o `order_cancelled` guarda `fromStatus`, `toStatus`, `adminId` de la sesión y `occurredAt`. La cancelación incluye el motivo y, si cambia el pago, su evento en esa transacción. Un conflicto o un error al guardar deja la operación sin cambios ni eventos nuevos.

Ambos endpoints vuelven a leer los estados si PostgreSQL detecta un conflicto de serialización. Si la verificación se confirma primero, la cancelación deriva ese abono a `refund_pending`. Si se confirma primero la cancelación, solicitar `verified` devuelve `409`. El admin puede registrar el abono con `refund_pending`, su monto exacto, motivo y referencia disponible. Si persiste un conflicto concurrente tras tres intentos, Express devuelve `409` y el cliente puede consultar el estado vigente.

### PATCH /api/admin/orders/:id/delivery

**Implementado en F5-03 (#54).** Requiere sesión administrativa vigente y el mismo control de origen que los cambios de pago y de estado. JSON con `method` igual a `walking` (a pie) o `external` (entrega externa coordinada manualmente). `coordinationNotes` es opcional y admite de 1 a 500 caracteres sin caracteres de control. Usa solo notas operativas sin datos personales ni bancarios. Omitir la nota conserva su valor previo y enviar `null` la borra.

**Respuesta.** `200 OK`, por ejemplo, `{"publicId":"PM-DEMO-001","method":"external","coordinationNotes":null}`. Si el pedido no existe, devuelve `404`. Los datos inválidos devuelven `422`. Si el pedido está en camino, entregado o cancelado, devuelve `409`.

Elegir el método conserva el estado del pedido, el estado del pago y el total de productos. El despacho es una acción explícita en `/status`. El costo de envío se informa y coordina manualmente antes del despacho y se paga aparte del QR de productos. La API guarda la nota para administración y registra quién actualizó la coordinación, sin copiar el texto libre a la auditoría.

## GET, POST y PATCH /api/admin/products

**Implementado en F4-07 (#48) y ampliado para gestionar fichas.** Las tres operaciones requieren una sesión vigente de un administrador activo. Las escrituras también requieren un origen permitido y registran actividad en la sesión.

**Listado.** `GET` usa los mismos parámetros de paginación del catálogo público y devuelve `products`, `nextOffset` y `categories` (arreglo de `{slug, name}`). Incluye productos inactivos y ordena por nombre y UUID. Cada ficha incluye los campos de escritura, `productId` e `imageUrl`.

**Alta.** `POST` exige los cinco campos del ejemplo. Devuelve `201 Created` con los valores guardados y el `productId` (UUID asignado por Express).

```json
{"name":"Producto demo","categorySlug":"snacks","priceMinor":1400,"active":true,"available":true}
```

**Edición.** `PATCH` exige `productId` (UUID) y al menos un campo editable o una foto. Conserva los campos omitidos y devuelve `200 OK` con el mismo formato del alta. Por ejemplo, `{"productId":"8507c03c-a41e-4451-b32a-21821d56b728","available":false}` marca el producto como agotado. El catálogo público sigue mostrando los productos activos agotados. `active: false` retira el producto del catálogo público con independencia de su disponibilidad.

El nombre debe contener texto, admite hasta 100 caracteres y se guarda sin espacios en los extremos. `categorySlug` debe corresponder al slug exacto de una categoría existente y admite hasta 100 caracteres. `priceMinor` acepta enteros de 0 a 2 147 483 647 en centavos de boliviano. `active` y `available` son booleanos JSON.

`description` (hasta 500 caracteres) e `imageAlt` (hasta 200) son opcionales y admiten `null` para limpiar el texto. La respuesta incluye los dos campos y `imageUrl`, que vale `null` mientras el producto carezca de foto.

**Subida opcional.** Para adjuntar o reemplazar una foto, envía `multipart/form-data` con el objeto serializado como JSON en `product` y un archivo en `photo`. Admite JPG, PNG o WebP fijos de hasta 2 MiB y 16 megapíxeles. Express comprueba el contenido y lo convierte a un WebP de hasta 1280 píxeles por lado. La ficha y la foto se guardan en la misma transacción. Un reemplazo cambia la URL cuando cambia el WebP publicado.

| HTTP | Código | Cuándo aplica |
| --- | --- | --- |
| `401` | `ADMIN_SESSION_REQUIRED` | Falta una sesión administrativa válida. |
| `403` | `ADMIN_ORIGIN_FORBIDDEN` | El origen está ausente o no está autorizado. |
| `404` | `NOT_FOUND` | El UUID válido de una edición no corresponde a un producto. |
| `413` | `PAYLOAD_TOO_LARGE` | La foto supera el límite permitido. |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | La foto es inválida o usa un tipo o dimensiones incompatibles. |
| `422` | `VALIDATION_ERROR` | El cuerpo incumple el contrato, incluye campos desconocidos o indica una categoría inexistente. |

Para ejecutar la integración, configura `PACHAMOLE_ADMIN_TEST_DATABASE_URL` con una base local descartable y migrada, como `pachamole_test_admin_products`, y ejecuta `pnpm --dir backend exec node --test test/admin-products.test.js`. [Configuración de PostgreSQL local](../../backend/prisma/README.md#autenticación-administrativa).

## GET, POST y PATCH /api/admin/home-banners

Requieren sesión administrativa y usan sus controles de origen y caché. `GET /api/admin/home-banners?limit=20&offset=0` admite la misma paginación y lista también los anuncios desactivados u ocultos. Cada fila añade `position`, `active` y `product` (nombre, precio en centavos, visibilidad y disponibilidad). `imageUrl` apunta a la vista previa autenticada `GET /api/admin/home-banners/:bannerId/image/:version`.

- `POST /api/admin/home-banners` requiere `multipart/form-data` con el objeto JSON en `banner` y una imagen en `image`. Campos requeridos del JSON son `productId` (UUID existente), `imageAlt` (1–200 caracteres), `position` (entero de 1 a 2147483647) y `active` (booleano). `expectedPriceMinor` es opcional y admite `null` o un entero no negativo de hasta 2147483647.
- `PATCH /api/admin/home-banners/:bannerId` acepta un objeto JSON con los campos que cambian. Usa el mismo multipart para reemplazar la imagen y envía `{}` en `banner` si solo cambia el arte. Desactiva con `{ "active": false }`.
- Las escrituras devuelven la ficha administrativa con 201 al crear y 200 al editar. Devuelven 404 si falta el anuncio, 413 si la imagen supera 2 MiB, 415 si su contenido no es un JPG, PNG o WebP válido de hasta 16 megapíxeles, y 422 para campos inválidos o producto inexistente. Express convierte la imagen a WebP y guarda el cambio junto con la actividad de la sesión.

El precio impreso sirve para controlar la publicación. El importe de compra lo determina el catálogo.

## GET y PATCH /api/admin/home-exam-notice

Requieren sesión administrativa. `PATCH` también exige el `Origin` configurado en `ADMIN_ORIGIN`. Acepta únicamente `{ "visible": true }` o `{ "visible": false }` y guarda el valor para todos los visitantes. Ambas operaciones devuelven `200` con `{ "visible": boolean }` y `Cache-Control: no-store`. Express devuelve `401` si falta una sesión válida, `403` si la escritura tiene un origen ausente o distinto y `422` si el cuerpo incumple el contrato.

## GET /api/slots?date=YYYY-MM-DD

**Implementado en F5-02 (#53).** Acceso público. Entrada sin cuerpo. El parámetro `date` requiere un solo valor en formato `YYYY-MM-DD` que representa el día en `America/La_Paz`. Una fecha ausente, repetida o inválida devuelve `422 VALIDATION_ERROR` con `error.details[].field` igual a `date`.

**Respuesta.** `200 OK` con `Cache-Control: no-store`. El campo aditivo `isOpenDay` indica si la fecha boliviana cae en sábado o domingo. Si es `false`, `slots` siempre es `[]`. Si es `true`, `slots` puede estar vacío por fecha pasada, anticipación insuficiente o falta de cupo. Cada elemento de `slots` tiene `requestedFor` con segundos y desfase explícito. Los elementos se ordenan desde la franja más temprana.

```json
{"date":"2026-12-05","timeZone":"America/La_Paz","isOpenDay":true,"slots":[{"requestedFor":"2026-12-05T12:30:00-04:00"}]}
```

La primera franja comienza en la apertura y las siguientes comienzan cada `ORDER_SLOT_INTERVAL_MINUTES` hasta antes del cierre. La anticipación se mide desde el reloj del servidor hasta el inicio de la franja y admite el límite exacto. La franja debe seguir siendo futura incluso con anticipación de cero. Se pueden reservar franjas futuras mientras el local está cerrado.

Cada franja cuenta los pedidos persistidos cuyo `requestedFor` cae desde su inicio inclusive hasta el inicio de la siguiente franja o el cierre, lo que ocurra primero. El límite superior es exclusivo. Esto incluye pedidos previos que se registraron con una hora manual dentro de ese intervalo. Los pedidos en cualquier estado salvo `cancelled` ocupan cupo. La cancelación administrativa libera el cupo y conserva el pedido en el historial. La consulta refleja la disponibilidad del momento y el registro vuelve a confirmarla en PostgreSQL. Un índice aditivo sobre `orders.requested_for` apoya ambas consultas.

### Configuración de franjas

Express lee estas variables al arrancar. Usa los valores predeterminados si están ausentes y rechaza una configuración inválida al iniciar. Todas las instancias deben compartir los mismos valores. El horario de referencia es de sábados y domingos, de 11:00 a 19:00 en Bolivia. La regla semanal se aplica sin configuración adicional. Con el intervalo predeterminado de 30 minutos, la última franja comienza a las 18:30.

| Variable | Valor inicial | Unidad y regla |
| --- | --- | --- |
| `ORDER_OPEN_TIME` | `11:00` | `HH:mm` de Bolivia, inclusive. |
| `ORDER_CLOSE_TIME` | `19:00` | `HH:mm` de Bolivia, exclusive. Si el valor supera las 19:00, Express aplica las 19:00. El cierre efectivo debe ser posterior a la apertura en el mismo día. |
| `ORDER_SLOT_INTERVAL_MINUTES` | `30` (provisional) | Minutos enteros entre inicios, de 1 a 1440. |
| `ORDER_MIN_NOTICE_MINUTES` | `30` (provisional) | Minutos enteros de anticipación, desde 0. |
| `ORDER_SLOT_CAPACITY` | `5` (provisional) | Pedidos por franja, entero positivo. |

### Integración en Datos de entrega

`Checkout.jsx` consulta `/api/slots` para la fecha elegida en hora de Bolivia. El cliente elige la fecha en el calendario nativo. Cambiarla limpia el horario del borrador. Con `isOpenDay: false`, el formulario muestra el aviso de cierre y bloquea el avance. Con `isOpenDay: true` y `slots: []`, muestra que la fecha carece de horarios disponibles. Antes de abrir la revisión, consulta de nuevo la fecha y exige que la franja siga disponible. El borrador conserva el `requestedFor` devuelto por Express y lo entrega a la revisión tal cual.

Al editar los datos desde la revisión, el formulario vuelve a consultar las franjas y señala si el horario guardado perdió su cupo. El registro sigue ocurriendo al pulsar «Confirmar pedido» en la revisión, donde Express confirma el cupo de forma transaccional. El reintento de un resultado incierto conserva la clave de idempotencia y el cuerpo original.

La recuperación automática desde la revisión ante un `422` de `requestedFor` o un `409` de cupo queda pendiente. Una selección diferente inicia otro intento con otra clave.

## GET /api/admin/analytics

**Implementado en F7-04 (#71)** a partir de los pagos verificados de F4-05. Requiere una sesión válida de un administrador activo, que es el permiso de acceso del MVP. Devuelve `401 ADMIN_SESSION_REQUIRED` sin una sesión válida. La respuesta incluye `Cache-Control: no-store`.

**Entrada.** Sin cuerpo. Query `groupBy` admite `university` (por defecto) o `product`. `limit` y `offset` usan las mismas reglas que el catálogo. Los valores inválidos o repetidos devuelven `422 VALIDATION_ERROR`.

**Respuesta.** `200 OK` con `rows` y `nextOffset`. Solo incluye ventas cuyo pago está actualmente en `verified`. Los ingresos cubren productos en centavos de boliviano. La agrupación se pagina por UUID ascendente y `nextOffset` es `null` cuando se llega al final. Una página vacía devuelve `{"rows":[],"nextOffset":null}`.

- Por universidad, `universityId` es el slug público. `orderCount` cuenta los pedidos pagados y `foodTotalMinor` suma sus totales guardados. Ejemplo `{"rows":[{"universityId":"udi","orderCount":1,"foodTotalMinor":2800}],"nextOffset":null}`.
- Por producto, `productId` es el UUID. `quantity` suma las unidades vendidas y `foodTotalMinor` suma los subtotales históricos de los ítems, incluidos los de productos que ya están inactivos. Ejemplo `{"rows":[{"productId":"8507c03c-a41e-4451-b32a-21821d56b728","quantity":2,"foodTotalMinor":2800}],"nextOffset":null}`.

## GET /api/admin/analytics/summary

Requiere una sesión administrativa vigente. Devuelve `401 ADMIN_SESSION_REQUIRED` si no hay sesión válida y `Cache-Control: no-store` en las respuestas.

**Entrada.** Sin cuerpo. Query `period` admite `today`, `7d` (predeterminado) o `30d`. Un valor inválido o repetido devuelve `422 VALIDATION_ERROR` con `error.details[].field` igual a `period`.

Los intervalos usan el calendario de `America/La_Paz`. El período actual incluye hoy y los días anteriores necesarios para completar su duración. El anterior abarca la misma cantidad de días calendario y termina justo antes del inicio del actual. Los límites se aplican desde la medianoche local inicial inclusiva hasta la medianoche posterior a la última fecha, exclusiva. La pertenencia al período se determina con `payments.verified_at`, la fecha y hora en que administración confirmó el abono. El cálculo incluye únicamente pagos cuyo estado actual es `verified`.

**Respuesta.** `200 OK`. Los ingresos cubren los productos en centavos de boliviano. El resumen cubre todos los pedidos del intervalo y se obtiene de una única instantánea de PostgreSQL. Las tablas históricas conservan la ruta y paginación del #71.

- `current` y `previous` contienen `startDate` y `endDate` como fechas calendario inclusivas `YYYY-MM-DD`, y `totals` con `foodTotalMinor`, `orderCount`, `quantity` y `averageTicketMinor`. El ticket promedio divide el total histórico de comida entre la cantidad de pedidos y redondea al centavo más cercano. Los cuatro totales valen `0` cuando no hay ventas.
- `daily` contiene un elemento `{date, foodTotalMinor}` por cada fecha del período actual, en orden ascendente. Incluye los días sin ventas con importe `0`.
- `universities` contiene `{universityId, name, foodTotalMinor, orderCount, quantity}` por universidad con ventas en el período actual. `universityId` es el slug público. Se ordena por ingresos descendentes y luego por slug ascendente.
- `topProducts` contiene hasta cinco elementos `{productId, name, quantity, foodTotalMinor}` del período actual. Ordena por unidades descendentes y luego por UUID ascendente. Usa cantidades y subtotales históricos e incluye productos inactivos. `name` viene del catálogo actual y puede ser `null` si no se resuelve la ficha.

```json
{
  "period": "today",
  "timeZone": "America/La_Paz",
  "current": {
    "startDate": "2026-12-11",
    "endDate": "2026-12-11",
    "totals": { "foodTotalMinor": 2800, "orderCount": 1, "quantity": 2, "averageTicketMinor": 2800 }
  },
  "previous": {
    "startDate": "2026-12-10",
    "endDate": "2026-12-10",
    "totals": { "foodTotalMinor": 0, "orderCount": 0, "quantity": 0, "averageTicketMinor": 0 }
  },
  "daily": [{ "date": "2026-12-11", "foodTotalMinor": 2800 }],
  "universities": [{ "universityId": "udi", "name": "UDI", "foodTotalMinor": 2800, "orderCount": 1, "quantity": 2 }],
  "topProducts": [{ "productId": "8507c03c-a41e-4451-b32a-21821d56b728", "name": "Producto demo", "quantity": 2, "foodTotalMinor": 2800 }]
}
```

[Especificación MVP](../product/SPEC_MVP.md) · [Modelo de datos y estados](MODELO_DATOS_ESTADOS.md) · [Línea base de seguridad](../security/BASELINE.md) · [Roadmap](../planning/ROADMAP.md)

## Lectura de fotos y banners durante la transición a Storage

Las rutas, los permisos, el tipo WebP y las cabeceras de caché de las imágenes siguen el contrato de cada endpoint. Cuando existe una referencia Storage verificada y Express está configurado, obtiene el objeto y comprueba su versión. Ante un fallo de lectura sirve el BYTEA de la misma versión desde PostgreSQL. Las subidas y reemplazos desde Administración verifican el WebP en su bucket antes de guardar la nueva versión. Un fallo devuelve `503 MEDIA_STORAGE_UNAVAILABLE` y conserva la ficha anterior. La vista previa administrativa conserva su control de sesión y los banners se almacenan en un bucket privado. [Operación de la copia](../../backend/prisma/README.md#preparar-la-copia-de-fotos-y-banners-a-supabase-storage).
