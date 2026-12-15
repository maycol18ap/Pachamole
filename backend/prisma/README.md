# PostgreSQL y Prisma

Prisma CLI y Prisma Client están fijados en `6.19.3`. El cliente generado se importa desde `src/config/prisma.js` en JavaScript ESM y abre la conexión cuando se usa. La comprobación de salud de Express sigue midiendo la disponibilidad HTTP. Las tablas de la aplicación y el historial de migraciones se alojan en el esquema PostgreSQL `pachamole`. [Modelo de datos y estados](../../docs/architecture/MODELO_DATOS_ESTADOS.md).

## Aplicar la migración en PostgreSQL local

Crea una base vacía y descartable llamada `pachamole_dev` en un PostgreSQL local. Usa un rol local propietario de esa base con permiso `CREATE` para que Prisma pueda crear el esquema `pachamole`. Copia `backend/.env.example` a `backend/.env` y ajusta usuario, contraseña y puerto. Ambas URLs pueden apuntar a la misma base local. Codifica los caracteres reservados de la contraseña como parte de la URL. Git ignora `backend/.env`.

Desde la raíz del repositorio, con Node `22.23.1` y pnpm `12.14.0`:

```bash
pnpm install --frozen-lockfile
pnpm --dir backend exec prisma validate
pnpm --dir backend db:generate
pnpm --dir backend exec prisma migrate deploy
pnpm --dir backend exec prisma migrate status
pnpm --dir backend db:check
PACHAMOLE_TEST_DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_dev?schema=pachamole' pnpm --dir backend test
```

El último comando usa la URL ficticia del ejemplo. Sustitúyela por la de tu base local para habilitar el caso que necesita PostgreSQL. `migrate deploy` aplica el SQL versionado y una segunda ejecución queda sin migraciones pendientes. `db:check` comprueba `DATABASE_URL` y, si falla, devuelve código `1` con un mensaje genérico. Este ejemplo permite comprobar ese resultado con una URL ficticia inválida.

```bash
DATABASE_URL='invalido://usuario_ficticio:clave_ficticia@127.0.0.1/pachamole_dev' pnpm --dir backend db:check
```

Prisma declara las claves, relaciones y enums. La migración añade `CHECK` para montos, cantidades, subtotal por ítem, tamaño positivo, verificación bancaria y coherencia entre actor y administrador. Los tipos de evento y de entidad de auditoría se guardan como texto. El flujo de Express aplicará el mínimo de ítems, pago y evento inicial, el total entre tablas, la idempotencia del registro y las transiciones. El flujo de subida aplicará el límite de tamaño y el tipo real del comprobante.

## Reconciliación de la migración de costos

`20261204000000_production_costs` se recuperó de `demo/costos-produccion` porque ya figura como aplicada en el historial de Supabase de producción. Conserva el SQL original y el SHA-256 `9330851ca73268ed49d7f448b8c12a7ac0c291b9019949cbde5a74937c7dcddf`. Al preparar una base vacía, Prisma la aplica después de `20261203000000_order_requested_for_index` y antes de `20261206000000_delivery_coordination`. En producción, el registro y su checksum existente identifican la migración como aplicada. [SQL original restaurado](migrations/20261204000000_production_costs/migration.sql)

`schema.prisma` representa `product_cost_sheets`, `product_cost_versions` y el campo opcional `order_items.cost_version_id`. Las claves foráneas compuestas vinculan cada referencia de versión con el mismo producto. Los pedidos de Express siguen creando ítems con ese campo en `NULL`. La reconciliación solo sincroniza el esquema y el historial versionado.

PostgreSQL impide eliminar un producto que tenga una ficha o una versión de costos y un administrador que figure en una versión. También impide eliminar una versión que sea la actual de una ficha o que esté asociada a un ítem de pedido. Una futura baja debe considerar esas referencias. La desactivación permite conservar el historial sin borrar la fila.

## Cargar el catálogo de prueba

Con el cliente Prisma generado y la migración aplicada según los pasos anteriores, ejecuta desde la raíz del repositorio.

```bash
pnpm --dir backend db:seed
```

Usa `DATABASE_URL` del entorno o de `backend/.env`. El seed requiere una conexión directa a PostgreSQL en `127.0.0.1`, `localhost` o `[::1]` y acepta `schema=pachamole` como único parámetro de la URL. Usa una base llamada `pachamole_dev` o `pachamole_test`, con un sufijo opcional como `_seed`. `NODE_ENV` puede estar sin definir o valer `development` o `test`. Antes de insertar, el seed verifica el nombre de la base y la dirección del servidor en la conexión de la transacción.

La carga incluye UDI, Univalle y UCEBOL, las categorías `snacks`, `combos` y `refrescos` y nueve productos de [catalogo-demo.json](seed-data/catalogo-demo.json). Los precios son **provisionales y exclusivos para pruebas**, en centavos de boliviano. Cada ejecución inserta los registros faltantes en una transacción. Usa los slugs únicos de universidades y categorías y UUID fijos para productos, por lo que las ediciones existentes se conservan al volver a ejecutar el comando.

Para reproducir la prueba de integración, crea una base local descartable `pachamole_test` vacía y ajusta la URL del ejemplo. La prueba ejecuta `db:seed` dos veces, verifica que la segunda carga reponga un producto faltante con su UUID original y deja las filas de prueba y sus ediciones en esa base. Para repetirla, usa otra base descartable vacía.

```bash
export DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_test?schema=pachamole'
export DIRECT_URL="$DATABASE_URL"
pnpm --dir backend exec prisma migrate deploy
PACHAMOLE_SEED_TEST_DATABASE_URL="$DATABASE_URL" pnpm --dir backend test
```

## Pruebas de pedidos

Aplica la migración a una base local descartable llamada `pachamole_test_orders` y define `PACHAMOLE_ORDERS_TEST_DATABASE_URL` con su URL y `schema=pachamole`. La suite crea pedidos y productos ficticios en esa base. Desde la raíz, ejecuta `pnpm --dir backend exec node --test test/orders.test.js`.

Con la misma variable, ejecuta `pnpm --dir backend exec node --test test/receipts.test.js` para comprobar la asociación y auditoría del comprobante y el conflicto con una verificación concurrente. La prueba usa pedidos y un administrador ficticios, conserva sus filas en la base descartable y elimina los archivos temporales.

## Autenticación administrativa

Configura `ADMIN_ORIGIN` como el origen completo del panel, sin ruta ni barra final. Usa HTTPS en el despliegue y mantén el panel y su API en el mismo sitio para que funcione `SameSite=Lax`. Para desarrollo local, usa por ejemplo `http://localhost:5173` y abre la API con el mismo nombre de host. Si el panel y la API tienen puertos distintos, usa `credentials: "include"` en `fetch`. Si falta `ADMIN_ORIGIN`, las solicitudes administrativas que cambian estado devuelven `403`.

Con `DATABASE_URL` y `DIRECT_URL` apuntando a la base del entorno elegido, aplica las migraciones y genera el cliente. Ejecuta el alta desde una terminal privada.

```bash
pnpm --dir backend exec prisma migrate deploy
pnpm --dir backend db:generate
pnpm --dir backend admin:create --username operacion
```

El comando pide la contraseña dos veces con entrada oculta y requiere al menos 15 caracteres y hasta 1024 bytes UTF-8. Captúrala en el prompt interactivo y guárdala en el gestor de contraseñas del equipo. Para habilitar el login de un administrador histórico, añade `--admin-id UUID` al comando. Las credenciales solo se pueden asignar así si ese registro todavía carece de ellas. Se conservan su ID, estado activo y vínculos con pagos y auditoría. Una cuenta nueva se crea activa.

El backend usa `@node-rs/argon2@2.2.1`, un enlace mantenido a Argon2 de Rust compatible con Node 22 y distribuido con binarios precompilados. Usa Argon2id con 19 MiB, 2 iteraciones, paralelismo 1 y un salt aleatorio individual de 16 bytes. La sesión almacena el SHA-256 del token aleatorio de 32 bytes. [Versiones de la dependencia](https://github.com/napi-rs/node-rs/releases/tag/@node-rs%2Fargon2%402.2.1).

El límite de login por IP usa `req.socket.remoteAddress` y cuenta una IPv4 representada como IPv6 en el mismo cupo que la IPv4 equivalente. Un proxy puede agrupar a usuarios bajo la misma IP y, en ese caso, compartirán el cupo de 30 solicitudes. Express ignora `X-Forwarded-For` y `Forwarded` para este límite. PostgreSQL reinicia cada contador al volver a usarlo tras su vencimiento. Las filas de contadores vencidos y sesiones revocadas o vencidas se pueden purgar mediante mantenimiento de la base.

Las rutas de producción se montan con la guarda de sesión en el router administrativo, que aplica la comprobación de origen para cambios de estado y `Cache-Control: no-store`. La opción `protectedRoutes` permite montar rutas auxiliares en las pruebas. Para renovar la inactividad tras una acción autorizada, la ruta llama a `recordAdminActivity(db, req.adminSession)`. `req.adminSession.adminId` está disponible para auditoría. Las lecturas y el polling solo usan la guarda.

Para reproducir la cola y los comprobantes de #45, aplica las migraciones existentes a una base local vacía llamada `pachamole_test_admin_orders` y ejecuta desde la raíz:

```bash
PACHAMOLE_ADMIN_ORDERS_TEST_DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_test_admin_orders?schema=pachamole' \
  pnpm --dir backend exec node --test test/admin-orders.test.js
```

Para reproducir la verificación bancaria, las incidencias y la cancelación de #46 y #47, aplica las migraciones existentes a una base local vacía llamada `pachamole_test_admin_order_changes`. La prueba crea administradores, pedidos y comprobantes ficticios y comprueba ambos órdenes de confirmación de la carrera entre verificación y cancelación.

```bash
PACHAMOLE_ADMIN_ORDER_CHANGES_TEST_DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_test_admin_order_changes?schema=pachamole' \
  pnpm --dir backend exec node --test test/admin-order-changes.test.js
```

Para probar el flujo, aplica las migraciones en una base local descartable llamada `pachamole_test_admin` y sustituye la URL ficticia por la de esa base.

```bash
PACHAMOLE_ADMIN_TEST_DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_test_admin?schema=pachamole' \
pnpm --dir backend exec node --test test/admin-auth.test.js
```

La suite monta una ruta protegida de prueba, crea cuentas ficticias y ajusta las fechas en PostgreSQL para comprobar los vencimientos de inmediato. Para verificar login y logout desde un cliente del mismo sitio, envía las dos solicitudes con el origen configurado y comprueba el `200` con cookie, el `204` que la expira y el `401` si se reenvía la cookie anterior. [Contrato de autenticación](../../docs/architecture/API_CONTRATO.md#post-apiadminlogin-y-post-apiadminlogout).

### Reset de una base local descartable

`migrate reset` borra el esquema y vuelve a aplicar sus migraciones. Úsalo únicamente para la base local descartable `pachamole_dev`. En el comando de ejemplo, sustituye solo el usuario, la contraseña y, si corresponde, el puerto local. Las dos URLs se fijan para ese proceso. Confirma el destino `127.0.0.1` y `pachamole_dev` en la salida de Prisma antes de aceptar el borrado.

```bash
DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_dev?schema=pachamole' \
DIRECT_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_dev?schema=pachamole' \
pnpm --dir backend exec prisma migrate reset
```

## Sincronizar el catálogo oficial en PostgreSQL local

Con el cliente Prisma generado y la migración aplicada, ejecuta el comando desde la raíz. Se aplican las mismas restricciones de destino y `NODE_ENV` que para el seed. Ambos comandos usan `DATABASE_URL` del entorno o de `backend/.env`.

```bash
pnpm --dir backend db:catalog:sync
```

La fuente es [catalogo-propuesto.json](../../design-source/catalogo/catalogo-propuesto.json). Cada producto requiere una categoría conocida, un UUID asignado y un precio confirmado en bolivianos con hasta dos decimales. Se guarda el precio en centavos enteros, `enMenuInicial` como `active` y `disponible` como `available`. La carga crea la categoría `extras` y asigna UUID fijos a Guacamole, Crema Agria y Ají Pacha. `Burrito al paso` conserva el UUID de `Nachos Pacha (Combo)` del demo y sale disponible en el catálogo oficial.

La misma carga lee `descripcion` y el WebP de `imagenes/` nombrado en `foto`. Prisma guarda el archivo WebP optimizado en `product_photos`, asociado al UUID. En los productos existentes que aún carecen de foto, la importación incorpora el WebP y completa una descripción vacía. Las fotos y descripciones gestionadas desde **Productos** en el panel se conservan al repetirla.

La sincronización gestiona productos por UUID y categorías por slug. En una transacción inserta los faltantes, actualiza los productos que coinciden con el demo y completa la presentación inicial de las fichas oficiales. Si los campos comerciales de un producto gestionado difieren de ambas versiones o una categoría gestionada tiene un nombre distinto, el comando identifica el conflicto, devuelve código `1` y revierte toda la carga. Revisa el registro indicado antes de volver a ejecutar. Las filas ajenas al catálogo, las universidades y el historial de pedidos se conservan. Para cargar universidades en una base nueva, usa `db:seed`.

En una base vacía, la carga oficial deja 12 productos y 4 categorías. La segunda ejecución informa cero creaciones y cero actualizaciones. Con Express apuntando a la misma base, consulta el catálogo en otra terminal.

```bash
pnpm --dir backend start
```

```bash
curl -fsS http://localhost:3000/api/products
```

La respuesta debe incluir El Originario con `priceMinor: 1500` y Burrito al paso con `available: true`, además de los tres productos en `extras`.

Para ejecutar las pruebas de integración, crea dos bases descartables, vacías y migradas. La prueba prepara el demo en la segunda y deja datos de prueba en ambas. Usa bases vacías distintas cuando quieras repetir la suite.

```bash
export PACHAMOLE_CATALOG_EMPTY_TEST_DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_test_catalog_empty?schema=pachamole'
export PACHAMOLE_CATALOG_DEMO_TEST_DATABASE_URL='postgresql://pachamole_local:clave_ficticia@127.0.0.1:5432/pachamole_test_catalog_demo?schema=pachamole'
for test_url in "$PACHAMOLE_CATALOG_EMPTY_TEST_DATABASE_URL" "$PACHAMOLE_CATALOG_DEMO_TEST_DATABASE_URL"; do
  DATABASE_URL="$test_url" DIRECT_URL="$test_url" pnpm --dir backend exec prisma migrate deploy
done
pnpm --dir backend exec node --test test/catalog-sync.test.js
```

## Sincronizar el catálogo oficial en Supabase de desarrollo

Aplica también la migración de fichas de catálogo. Para la carga, el rol necesita lectura e inserción en `product_photos`. El rol de Express necesita lectura, inserción y actualización en esa tabla para publicar y reemplazar imágenes.

En **Connect** del proyecto de desarrollo, identifica su referencia y copia una URL PostgreSQL. Se admite la conexión directa y los poolers oficiales de sesión o de transacción. La referencia debe coincidir con el host `db.<referencia>.supabase.co` o con el sufijo `.<referencia>` del usuario en el pooler compartido. Selecciona el proyecto de desarrollo en el panel antes de copiar la referencia.

El comando usa `DATABASE_URL` del entorno o de `backend/.env`, como Express. Requiere la base `postgres`, el esquema `pachamole`, `sslmode=require`, el cliente Prisma generado y la migración inicial aplicada. El rol necesita acceso al esquema, lectura e inserción en categorías y lectura, inserción y actualización en productos. Para la carga, el comando activa la verificación del certificado del servidor y configura `pgbouncer=true` en el puerto `6543`. Si la CA del servidor requiere configuración adicional, usa `sslcert` con la ruta al certificado CA de Supabase en formato PEM. [Conexiones de Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) y [conector PostgreSQL de Prisma 6](https://docs.prisma.io/docs/orm/v6/overview/databases/postgresql).

Ejemplo ficticio de `DATABASE_URL` con el pooler de sesión para un equipo con IPv4.

```dotenv
DATABASE_URL="postgresql://rol_catalogo.pachamoledevficticio:clave_ficticia@aws-0-region-ficticia.pooler.supabase.com:5432/postgres?schema=pachamole&sslmode=require"
```

Tras revisar y autorizar la escritura, ejecuta desde la raíz con la referencia de tu proyecto en lugar de la ficticia. `NODE_ENV` admite `development` o quedar sin definir.

```bash
NODE_ENV=development pnpm --dir backend db:catalog:sync:supabase-dev --project-ref pachamoledevficticio
```

La carga compara la referencia con la URL antes de conectar y comprueba la base y el rol de la sesión dentro de la transacción. Comparte con el comando local la validación del JSON, los UUID y el tratamiento de conflictos. El resumen informa cuántos productos creó y actualizó. Espera 12 creaciones y 0 actualizaciones en una base vacía, y 0 y 0 al repetir la carga. Una edición manual en conflicto se conserva y revierte toda la ejecución con código `1`.

### Verificar el catálogo desde Express en Fedora

Usa el Express que consulta el mismo proyecto y esquema. Si hace falta iniciarlo, ejecuta `pnpm --dir backend start`. Desde la raíz, la siguiente comprobación recorre `GET /api/products` y cuenta los productos oficiales por UUID para que las filas ajenas al catálogo no alteren la verificación. Ajusta el puerto de ejemplo si corresponde.

```bash
node --input-type=module <<'NODE'
import assert from "node:assert/strict";
import source from "./design-source/catalogo/catalogo-propuesto.json" with { type: "json" };
import { validateOfficialCatalog } from "./backend/prisma/catalog-data.js";

const officialIds = new Set(validateOfficialCatalog(source).map(({ id }) => id));
const products = [];
let offset = 0;
do {
  const response = await fetch(`http://localhost:3000/api/products?limit=100&offset=${offset}`);
  assert.equal(response.status, 200);
  const page = await response.json();
  products.push(...page.products.filter(({ productId }) => officialIds.has(productId)));
  offset = page.nextOffset;
} while (offset !== null);

assert.equal(new Set(products.map(({ productId }) => productId)).size, 12);
const categorySlugs = [...new Set(products.map(({ category }) => category.slug))].sort();
assert.deepEqual(categorySlugs, ["combos", "extras", "refrescos", "snacks"]);
assert.equal(products.find(({ name }) => name === "El Originario")?.priceMinor, 1500);
console.log("12 productos oficiales, 4 categorías y El Originario a 1500 centavos.");
NODE
```

## Express en Vercel y PostgreSQL en Supabase

### Aplicación (`DATABASE_URL`)

Configura el secreto solo en el entorno de servidor de Vercel. Copia **Transaction pooler** desde **Connect** en Supabase y conserva `schema=pachamole`, `sslmode=require` y `pgbouncer=true`. `connection_limit=1` es un punto de partida por instancia de Express. Usa un rol de aplicación con acceso al esquema y concede permisos sobre las tablas según lo requieran los módulos. Mantén `pachamole` fuera de **Exposed schemas** en la configuración de Data API. Ejecuta `pnpm --dir backend db:generate` al construir desde la raíz del workspace para generar el cliente para el entorno de Vercel. [Prisma en Supabase](https://supabase.com/docs/guides/database/prisma), [esquemas de la Data API](https://supabase.com/docs/guides/api/using-custom-schemas), [generación de Prisma Client en Vercel](https://www.prisma.io/docs/orm/v6/prisma-client/deployment/serverless/deploy-to-vercel).

```dotenv
DATABASE_URL="postgresql://rol_app.proyecto-ficticio:clave-ficticia@aws-0-region-ficticia.pooler.supabase.com:6543/postgres?schema=pachamole&sslmode=require&pgbouncer=true&connection_limit=1"
```

### Migraciones (`DIRECT_URL`)

Configura `DIRECT_URL` solo en el entorno protegido del operador o del proceso de migración. En **Connect** elige **Direct connection** o, si necesitas IPv4, **Session pooler** en el puerto `5432`. Usa un rol con permiso para crear el esquema y administrar sus objetos. Conserva `schema=pachamole` y `sslmode=require`. [Tipos de conexión en Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres).

```dotenv
# Direct connection
DIRECT_URL="postgresql://rol_migracion:clave-ficticia@db.proyecto-ficticio.supabase.co:5432/postgres?schema=pachamole&sslmode=require"
# Alternativa Session pooler
# DIRECT_URL="postgresql://rol_migracion.proyecto-ficticio:clave-ficticia@aws-0-region-ficticia.pooler.supabase.com:5432/postgres?schema=pachamole&sslmode=require"
```

Para una base de desarrollo de Supabase con el esquema `pachamole` vacío o ausente, ejecuta `pnpm --dir backend exec prisma migrate deploy` y `pnpm --dir backend exec prisma migrate status` con las dos variables definidas en el entorno protegido. Prisma Migrate usa `DIRECT_URL`. En un proceso dedicado exclusivamente a migraciones, también puedes asignar el valor de `DIRECT_URL` a `DATABASE_URL` dentro de ese proceso. Mantén los diagnósticos del CLI en el entorno de operación. Para corregir un esquema compartido ya migrado, prepara una nueva migración revisada. [Aplicación de migraciones con Prisma](https://www.prisma.io/docs/orm/v6/prisma-client/deployment/deploy-migrations-from-a-local-environment).

## Preparar la copia de fotos y banners a Supabase Storage

El comando usa la conexión PostgreSQL del entorno de **desarrollo** y valida que corresponda al proyecto indicado. En modo simulación lista todas las versiones actuales y sus destinos. Lee únicamente identificadores y versiones de PostgreSQL. Puede ejecutarse contra la base existente antes de aplicar la migración de referencias y sin claves de Storage.

```bash
NODE_ENV=development pnpm --dir backend media:copy:supabase-dev --project-ref TU_REFERENCIA_DEV --dry-run
```

Configura las variables en el entorno protegido de Express o en su archivo local. Usa una referencia de proyecto de 20 caracteres en el comando. El comando admite el pooler de sesión en 5432 o el de transacciones en 6543 para `DATABASE_URL`. La simulación de desarrollo se verificó con el de transacciones.

| Variable | Valor |
| --- | --- |
| `DATABASE_URL` | Conexión PostgreSQL de Supabase de desarrollo con `schema=pachamole` y `sslmode=require`. |
| `DIRECT_URL` | Conexión directa o pooler de sesión del mismo proyecto para Prisma Migrate. |
| `SUPABASE_MEDIA_URL` | URL del proyecto de desarrollo, con formato `https://TU_REFERENCIA_DEV.supabase.co`. |
| `SUPABASE_MEDIA_SECRET_KEY` | Clave secreta de servidor `sb_secret_…` del mismo proyecto. Guárdala solo en el backend. |

Para ejecutar la copia, el rol de PostgreSQL necesita consultar las fotos y los banners y actualizar sus referencias `storage_path`. La copia usa los buckets existentes `media-publica` y `media-privada` y verifica su visibilidad antes de subir archivos. Las fotos del catálogo se guardan en `media-publica/productos/ID/VERSION.webp` y los banners, incluidos los que están publicados, en `media-privada/banners/ID/VERSION.webp`. Así cada solicitud pública de banner sigue pasando por las reglas de publicación de Express.

**Tras revisar el inventario y autorizar la ejecución**, aplica la migración aditiva `20261209000000_catalog_media_storage` en desarrollo, genera el cliente y ejecuta la copia con las variables de Storage configuradas.

```bash
pnpm --dir backend exec prisma migrate deploy
pnpm --dir backend db:generate
NODE_ENV=development pnpm --dir backend media:copy:supabase-dev --project-ref TU_REFERENCIA_DEV --apply
```

Para limitar la operación a un solo banner, añade `--banner-id UUID_DEL_BANNER` después de `--dry-run` o `--apply`.

Cada transferencia usa una ruta versionada y nunca sobrescribe el objeto. El comando descarga el archivo y valida tipo, tamaño y SHA-256 antes de enlazarlo si los bytes originales siguen vigentes. Si ya existe un objeto idéntico, reutiliza esa copia. Cuando un objeto es incorrecto o el original cambia durante la transferencia, se conserva la ficha actual y el comando devuelve estado de salida distinto de cero. Una copia de una versión reemplazada puede quedar sin referencia en Storage para su revisión posterior.

Express mantiene las mismas URLs de imágenes. Lee la copia verificada si está configurado y vuelve al BYTEA si la copia falta, falla o difiere de la versión esperada. Administración sube y verifica cada imagen nueva antes de guardar en PostgreSQL los bytes, la versión y la referencia. Si Storage no está configurado o la comprobación falla, el panel recibe un error y los datos anteriores se conservan. Para volver temporalmente a PostgreSQL, retira ambas variables `SUPABASE_MEDIA_*` de Express y reinícialo.

Las pruebas descartables usan PostgreSQL con el esquema migrado y un servidor HTTP local que simula los dos buckets. Con una base vacía y local `pachamole_test_media`, define `PACHAMOLE_MEDIA_TEST_DATABASE_URL` y ejecuta `pnpm --dir backend exec node --test test/media-copy.test.js`.
