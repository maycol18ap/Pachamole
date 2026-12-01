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

La sincronización gestiona productos por UUID y categorías por slug. En una transacción inserta los faltantes, actualiza los productos que coinciden con el demo y deja intactos los que ya coinciden con el oficial. Si un producto gestionado difiere de ambas versiones o una categoría gestionada tiene un nombre distinto, el comando identifica el conflicto, devuelve código `1` y revierte toda la carga. Revisa el registro indicado antes de volver a ejecutar. Las filas ajenas al catálogo, las universidades y el historial de pedidos se conservan. Para cargar universidades en una base nueva, usa `db:seed`.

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
