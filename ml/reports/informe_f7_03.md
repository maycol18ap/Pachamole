# Informe académico reproducible y limitaciones — Tarea `[F7-03]`

- **ID de planificación:** F7-03 (Issue `#70`, Fase F7, Área: `ml`, Prioridad: P1)
- **Dependencias:** F7-02
- **Semilla fija:** `SEED = 42`
- **Tipo de datos:** Sintéticos (`tipo_dato = "sintetico"`, sin personas reales)

---

## 1. Reproducibilidad y entorno

La instalación y los comandos para generar el CSV, evaluar ambas configuraciones y correr la suite desde la raíz del repositorio están en el [README](../README.md).

El CSV contiene 1.500 filas (500 horas × 3 universidades). Cada fila representa un conteo simulado de pedidos para una universidad en una hora. Las tasas de Poisson son supuestos del experimento y se usan sin calibración con datos reales de Pachamole.

La revisión reprodujo las métricas con Python `3.13.18` en Linux, NumPy `2.5.3`, pandas `3.0.6` y scikit-learn `1.9.1`. La suite pasó las 8 pruebas con pytest `9.2.0`.

---

## 2. Resultados de evaluación temporal (`F7-02`)

El experimento pronostica la demanda sintética de cada universidad **una hora adelante**, con el volumen de la hora anterior de esa misma universidad ya observado. La evaluación usa ese conteo observado incluso cuando la hora anterior cae dentro del tramo de prueba. El preprocesador y Ridge se ajustan una sola vez con el tramo de entrenamiento.

- **División temporal (`train/test`):** corte cronológico sin mezcla aleatoria (`80 %` train / `20 %` test).
  - **Train hasta:** `2026-11-17 23:00:00` (`1197` filas)
  - **Test desde:** `2026-11-18 00:00:00` (`300` filas)
- **Métricas globales (`alpha = 1.0`):**
  - **Baseline (`MAE` / `RMSE`):** `3.2600` / `4.3696`
  - **Modelo (`MAE` / `RMSE`):** `2.0574` / `2.7169`
- **Métricas e interpretación por universidad (`alpha = 1.0`):**
  - **UCEBOL (`n=100`):** Baseline `MAE = 3.2700`, `RMSE = 4.5177` | Modelo `MAE = 1.9799`, `RMSE = 2.7981`. El modelo reduce el `MAE` en `1.29` pedidos frente al *baseline*. La diferencia entre `RMSE` y `MAE` del modelo es de `0.82` pedidos.
  - **UDI (`n=100`):** Baseline `MAE = 3.4400`, `RMSE = 4.6130` | Modelo `MAE = 2.1019`, `RMSE = 2.6612`. El modelo reduce el `MAE` en `1.34` pedidos frente al *baseline*. La diferencia entre `RMSE` y `MAE` del modelo es de `0.56` pedidos.
  - **Univalle (`n=100`):** Baseline `MAE = 3.0700`, `RMSE = 3.9484` | Modelo `MAE = 2.0904`, `RMSE = 2.6896`. El modelo reduce el `MAE` en `0.98` pedidos frente al *baseline*. La diferencia entre `RMSE` y `MAE` del modelo es de `0.60` pedidos.

El RMSE da más peso a los errores grandes porque eleva los errores al cuadrado antes de promediarlos.

---

## 3. Prueba negativa: caso donde el modelo no supera al baseline

- Comando desde la raíz del repositorio `python ml/src/evaluacion_temporal.py --alpha 100000`
- **Resultado global:** el *baseline* obtiene `MAE = 3.2600` y `RMSE = 4.3696`, mientras que el modelo `Ridge` sobre-regularizado empeora a `MAE = 3.6670` y `RMSE = 4.7257`.
- **Resultados por universidad (`n=100` cada una):**
  - **UCEBOL:** Baseline `MAE = 3.2700`, `RMSE = 4.5177` vs. Modelo `MAE = 3.5227`, `RMSE = 4.7432` (empeora el `MAE` en `0.25` pedidos).
  - **UDI:** Baseline `MAE = 3.4400`, `RMSE = 4.6130` vs. Modelo `MAE = 3.7275`, `RMSE = 4.6492` (empeora el `MAE` en `0.29` pedidos).
  - **Univalle:** Baseline `MAE = 3.0700`, `RMSE = 3.9484` vs. Modelo `MAE = 3.7509`, `RMSE = 4.7837` (empeora el `MAE` en `0.68` pedidos).

Con un `alpha` de `100000.0`, la regularización encoge los coeficientes de Ridge hacia cero y las predicciones tienden a acercarse a la media de los conteos de entrenamiento. El modelo refleja menos las diferencias asociadas al rezago horario (`lag_1_pedidos`), las franjas y las universidades. En esta evaluación, sus errores superan los del *baseline*.

---

## 4. Limitaciones y validez

- **No valida demanda real:** este estudio utiliza exclusivamente datos sintéticos generados bajo supuestos de simulación (`SEED = 42`) y **no afirma validez predictiva sobre demanda real** en operaciones de Pachamole ni sobre comportamiento real de clientes.
- **Limitaciones principales:** ausencia de datos históricos reales de ventas, estacionalidad real (exámenes, clima, eventos), y variables de catálogo/precios o promociones no modeladas en la serie base.
