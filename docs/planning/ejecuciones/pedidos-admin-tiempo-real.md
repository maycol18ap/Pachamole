# Pedidos administrativos en tiempo real

La administración necesita ver un pedido recién registrado mientras trabaja en `#/admin/pedidos`. En `main` el panel consulta los pedidos al abrir, cambiar filtros o pulsar «Actualizar pedidos». El trabajo se aísla en `feat/admin-pedidos-tiempo-real`.

1. Agregar un canal SSE autenticado en Express. El registro público emite un aviso después de confirmar una creación nueva. El aviso lleva solo el tipo de evento. Probar conexión autorizada, sesión revocada, pedido nuevo y reintento idempotente.
2. Conectar el panel al canal y reutilizar la consulta autenticada con la vista, página y filtros actuales. Conservar el detalle y el comprobante abiertos. Volver a consultar al reconectar y cada cinco segundos en primer plano si se interrumpe el canal. Agrupar avisos y coordinar las lecturas con los guardados.
3. Validar en dos ventanas con datos descartables, ejecutar las suites y la compilación, y entregar la rama para revisión. Antes del despliegue, comprobar que Railway use una réplica y entregue los eventos sin almacenarlos en búfer.

El contrato del listado, los pagos y el esquema de datos se conservan. El contrato del canal se documenta en [API_CONTRATO.md](../../architecture/API_CONTRATO.md). El canal no extiende la duración de la sesión y su latido revalida el acceso. Una reversión del cambio recupera el refresco manual sin intervención en la base. Si una instalación escala a varias réplicas, requiere un mecanismo compartido para entregar los avisos inmediatamente.
