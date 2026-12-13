# Simulación de demanda en Estadísticas

- Mostrar en Administración el tramo de prueba del experimento sintético de F7 y permitir comparar el baseline con Ridge para cada universidad.
- Reutilizar el generador, el corte temporal y la evaluación de `ml/`. Exportar con semilla 42, proporción 80/20 y `alpha=1`, la configuración principal del informe #70.
- Versionar el JSON junto al frontend y cargarlo desde la pestaña «Simulación de demanda». Conservar el dashboard de ventas y sus consultas administrativas en su propia pestaña.
- Verificar fechas, filas, rezago y métricas globales y por universidad contra la evaluación. Comprobar en escritorio y móvil el selector, la leyenda, el gráfico y el regreso al dashboard.
- El JSON contiene conteos sintéticos y resultados del experimento. Usa las dependencias existentes y no cambia el API ni el esquema. La reversión consiste en retirar la pestaña y la exportación.
