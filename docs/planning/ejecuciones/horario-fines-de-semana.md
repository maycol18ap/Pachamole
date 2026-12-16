# Horario exclusivo de fines de semana

- Aplicar a las nuevas reservas la atención de sábados y domingos de 11:00 a 19:00 en `America/La_Paz`. El cliente puede reservar durante la semana y elige la fecha de entrega.
- La rama `feat/horario-fines-de-semana` parte de `fe96405`. `order-schedule.js` comparte las reglas de franja entre la consulta y el registro. `Checkout.jsx` vuelve a consultar la disponibilidad antes de abrir la revisión.
- Incorporar un indicador aditivo a `GET /api/slots` y usarlo en el selector nativo. Verificar la disponibilidad y el registro directo por HTTP, y después probar el checkout y el footer en escritorio y móvil.
- Conservar el orden de validación de idempotencia y la transacción de cupo. Verificar reservas anticipadas, fechas y horas límite, cambio de día en Bolivia, cupo agotado y reintentos de pedidos previos.
- Preparar una consulta de solo lectura con identificadores públicos, fechas y estados para que administración revise las entregas futuras entre semana antes de publicar. El cambio no requiere migraciones, dependencias ni variables nuevas.
- Si se revierte la versión, Express vuelve a ofrecer el horario diario anterior. Los pedidos registrados durante cualquiera de las versiones conservan sus datos y su historial.

## Pedidos futuros para revisión

Antes de publicar, administración puede ejecutar este bloque en PostgreSQL con acceso de lectura autorizado. Devuelve los pedidos pendientes de atención de lunes a viernes cuya entrega sigue siendo futura. La fecha mostrada usa el calendario de Bolivia. Los pedidos entregados y cancelados se conservan en el historial.

```sql
BEGIN TRANSACTION READ ONLY;

SELECT public_id,
       requested_for AT TIME ZONE 'America/La_Paz' AS entrega_hora_bolivia,
       order_status
FROM pachamole.orders
WHERE requested_for > CURRENT_TIMESTAMP
  AND EXTRACT(ISODOW FROM requested_for AT TIME ZONE 'America/La_Paz') BETWEEN 1 AND 5
  AND order_status NOT IN ('delivered', 'cancelled')
ORDER BY requested_for, public_id;

COMMIT;
```

El ID público permite ubicar cada pedido en administración para acordar cómo atenderlo. Tanto el seguimiento existente como el reintento con la misma clave y el mismo cuerpo siguen disponibles.

## Verificación local

Ejecutar `pnpm --dir backend test` con las bases locales descartables que indican las suites de integración. Para las pruebas de horarios, `PACHAMOLE_ORDERS_TEST_DATABASE_URL` apunta a una base `pachamole_test` o `pachamole_test_*` en localhost con el esquema `pachamole` ya aplicado. Ejecutar también `pnpm --dir frontend lint`, `pnpm --dir frontend test`, `pnpm run build` y `git diff --check`.

Con Express sirviendo la compilación y la API en el mismo origen, añadir un producto y abrir el checkout. Verificar que la fecha empieza vacía. Elegir viernes o lunes para ver el aviso de cierre y el bloqueo del avance. Elegir sábado y domingo para comparar las franjas del selector con `GET /api/slots`. En un fin de semana con cupos agotados, comprobar el mensaje de falta de horarios. Seleccionar una franja devuelta por la API, revisar y confirmar el pedido. Repetir en una ventana móvil y verificar el horario del footer.
