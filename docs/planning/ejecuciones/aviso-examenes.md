# Aviso de exámenes en Inicio

- Colocar el aviso entre Destacados y el acceso al menú. React conserva el texto y usa las dos mascotas existentes.
- Añadir una fila de configuración en el esquema `pachamole`, con un booleano inicialmente en `false`. Express consulta esa fila en una ruta pública dedicada y la modifica en una ruta administrativa con sesión y origen validado.
- Probar la migración sobre el esquema anterior en PostgreSQL local. Verificar el estado anterior y posterior a cada cambio en Inicio, el carrusel publicado y las respuestas ante falta de sesión, origen incorrecto y JSON inválido. Revisar la disposición en escritorio y móvil.
- El riesgo de despliegue es arrancar la versión nueva con la tabla pendiente de crear. Aplicar la migración antes del arranque. Para revertir, volver a la versión anterior de la aplicación y conservar la tabla y su valor.

## Verificación local

1. Configura `DATABASE_URL` y `DIRECT_URL` con una base local descartable llamada `pachamole_test_examenes` y `schema=pachamole`. Ejecuta `pnpm --dir backend exec prisma migrate deploy` y `pnpm --dir backend db:generate`.
2. Ejecuta `PACHAMOLE_EXAM_NOTICE_TEST_DATABASE_URL="$DATABASE_URL" pnpm --dir backend exec node --test test/home-exam-notice.test.js`.
3. Carga el catálogo y crea una cuenta ficticia con los comandos locales de la [guía de Prisma](../../../backend/prisma/README.md). Abre `/#/admin/publicidad`, inicia sesión y usa «Mostrar aviso de exámenes». Comprueba ambos estados desde Inicio y recarga las dos pantallas. Revisa el carrusel y el aviso en escritorio y móvil.

## Orden en Railway

1. Con la versión nueva revisada, aplica `pnpm --dir backend exec prisma migrate deploy` desde un entorno de operación protegido que tenga acceso al Supabase del piloto. Verifica el destino de `DIRECT_URL`, los permisos de lectura y actualización sobre `pachamole.home_exam_notice` para el rol de Express, y que `pnpm --dir backend exec prisma migrate status` confirme la migración. Si usas el paso Pre-Deploy de Railway, ejecuta allí la migración después del build y antes de que arranque la aplicación. [Conexión para migraciones](../../../backend/prisma/README.md#migraciones-direct_url) · [Pre-Deploy de Railway](https://docs.railway.com/deployments/pre-deploy-command).
2. Publica el servicio con `pnpm run build` y `pnpm start`, según los ajustes del piloto. Confirma `ADMIN_ORIGIN` con el origen HTTPS exacto del servicio. [Configuración del piloto](../../../README.md#piloto-en-railway-con-un-solo-servicio-node).
3. Comprueba que `GET /api/home-exam-notice` responda inicialmente `{ "visible": false }` tras aplicar la migración por primera vez. Activa el aviso desde Administración cuando corresponda.
