# Resumen por período de Estadísticas

- Administración podrá comparar ventas verificadas de hoy, 7 días o 30 días con el intervalo calendario inmediatamente anterior de igual duración. Los períodos incluyen el día actual y se calculan en `America/La_Paz`.
- La rama ya contiene la vista y las tablas del #71. `Payment.verifiedAt` registra la confirmación del abono. Se añade `GET /api/admin/analytics/summary`, bajo la sesión administrativa de Express, y se conserva el contrato de las tablas.
- Reutilizar los límites de día de Bolivia. Leer las ventas y sus ítems en lotes dentro de una instantánea de PostgreSQL, y agregar todos los resultados del intervalo. La respuesta contiene métricas agregadas y nombres de catálogo. El rango máximo es de 60 días entre ambos períodos.
- Conectar el selector y los gráficos dentro de `AdminConsole`. El resumen tendrá carga, error con reintento, vacío y aviso de comparación sin ventas. Las tablas históricas seguirán disponibles debajo.
- Probar el cambio de día en UTC y Bolivia, el estado actual del pago, la comparación, los lotes y la diferencia con una página de resultados. Revisar la navegación y el diseño en navegador de escritorio y móvil.
- La reversión consiste en retirar los cambios de Express y React. La implementación usa el esquema, las sesiones y las dependencias existentes.
