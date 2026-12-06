# Costos de producción para la demostración

La administración selecciona un producto del catálogo, ajusta su receta, guarda una versión, descarga su ficha y consulta la estimación que correspondía al registrar un pedido.

La rama `demo/costos-produccion` parte de `adb1bb3`. El panel reutilizará el login de `frontend/src/AdminOrders.jsx`, el router administrativo de Express y la transacción serializable de `orders.service.js`. Prisma añadirá versiones y referencias opcionales. El libro privado tiene siete hojas, costos fijos y tres ingredientes excluidos del subtotal original. Se incorporará ExcelJS al backend para leer y exportar XLSX.

1. Compartir el cálculo en JavaScript. Verificar unidades, parámetros, costos manuales, exclusiones y resultados de las siete hojas con tolerancia numérica.
2. Añadir el historial a Prisma, guardar por comparación con la versión vigente y capturar esa referencia en la transacción del pedido. Probar en PostgreSQL descartable con pedidos previos, ediciones simultáneas y reintentos.
3. Incorporar rutas administrativas, la pantalla JSX y la descarga de una sola ficha. Verificar sesión, origen, catálogo, historial y fórmulas. La importación ofrece vista previa y requiere confirmación explícita de las asociaciones por ID. Pico de gallo queda como referencia en el libro privado.
4. Ejecutar las suites existentes, Prisma, lint, build y un recorrido en navegador. Mantener los archivos financieros fuera del repositorio y las respuestas públicas limitadas a su contrato actual.

Para revertir la aplicación se retiran la pantalla, las rutas y la captura de nuevas referencias. Se conservan las tablas y el historial existentes. Las migraciones compartidas requieren autorización. Los riesgos principales son la exposición de montos privados, la pérdida de cambios concurrentes y la confusión entre costos estimados y pagos. La sesión y el origen protegen el acceso, el guardado detecta versiones obsoletas y las estimaciones quedan separadas del total de comida.
