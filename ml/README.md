# Módulo ML — Pronóstico de demanda sintética

Este conjunto de datos contiene volúmenes ficticios de pedidos para el análisis experimental de demanda.

## Instalación

Desde la raíz del repositorio, crea un entorno virtual con Python 3.13 e instala las versiones del experimento.

```bash
python3.13 -m venv ml/.venv
source ml/.venv/bin/activate
python -m pip install numpy==2.5.3 pandas==3.0.6 scikit-learn==1.9.1 pytest==9.2.0
```

En Windows con PowerShell, usa `py -3.13 -m venv ml/.venv` para crear el entorno y `.\ml\.venv\Scripts\Activate.ps1` para activarlo.

## Generación y evaluación

Con el entorno activo, ejecuta estos comandos desde la raíz del repositorio.

```bash
python ml/src/generate_dataset.py --seed 42
python ml/src/evaluacion_temporal.py --alpha 1
python ml/src/evaluacion_temporal.py --alpha 100000
```

El generador escribe [`ml/data/synthetic/demand_data.csv`](data/synthetic/demand_data.csv) en UTF-8. El CSV contiene 1.500 filas (500 horas consecutivas × 3 universidades) desde el 1 de noviembre de 2026 a las 08:00. Cada fila contiene el conteo simulado de pedidos para una universidad en una hora.

La evaluación compara Ridge con el volumen observado la hora anterior en la misma universidad. El [informe](reports/informe_f7_03.md) recoge las métricas de ambas configuraciones de `alpha`.

## Exportación para Estadísticas

Desde la raíz, con el mismo entorno Python del informe, ejecuta:

```bash
python -m ml.src.exportar_simulacion
```

El comando genera [`frontend/src/admin/demand-simulation.json`](../frontend/src/admin/demand-simulation.json). Usa el generador con semilla `42`, el corte temporal 80/20 y `alpha=1`, la configuración principal del informe. La exportación calcula las predicciones con el mismo evaluador y genera el conjunto sintético en memoria.

El JSON contiene las 300 filas del tramo de prueba, ordenadas por hora y universidad, con fecha ISO 8601 en hora de Bolivia, conteo observado y predicciones del baseline y Ridge. Incluye MAE y RMSE globales y por universidad. Las predicciones decimales y las métricas se redondean a diez decimales en el archivo. La prueba de exportación recalcula los errores usando esas filas y los compara con la evaluación de F7.

## Columnas del CSV

| Columna | Descripción |
| --- | --- |
| `fecha_hora` | Hora local simulada de registro del pedido en `America/La_Paz`, en formato `AAAA-MM-DD HH:MM:SS`. |
| `dia_semana` | Día de la semana en inglés, derivado de `fecha_hora`. |
| `universidad` | Universidad asociada al volumen simulado (`UDI`, `Univalle` o `UCEBOL`). |
| `franja_horaria` | Franja de la hora de registro (`manana`, `tarde` o `noche`). |
| `volumen_pedidos` | Cantidad ficticia de pedidos registrados en esa hora y universidad, como entero no negativo. |
| `tipo_dato` | Etiqueta `sintetico` en todas las filas. |

## Supuestos de la simulación

La semilla fija `42` inicializa el generador de números aleatorios de NumPy. Con las mismas versiones de las dependencias, volver a ejecutar el script reproduce el CSV.

El volumen de pedidos se muestrea con una distribución de Poisson. Sus tasas son supuestos del experimento y se usan sin calibración con datos reales de Pachamole. El promedio entre semana es 9 para `manana` (07:00–11:59), 16 para `tarde` (12:00–17:59) y 6 para `noche` (18:00–06:59). El sábado y el domingo se aplica un factor de 0,6 a esos promedios, con un mínimo de 2. UDI, Univalle y UCEBOL usan la misma distribución en cada hora y reciben un valor simulado por separado.

La simulación cubre las 24 horas del día, por lo que incluye registros fuera del horario de atención de referencia del MVP (11:00–22:00).

## Pruebas

Desde la raíz del repositorio, ejecuta la suite con el entorno activo.

```bash
python -m pytest -v ml
```
