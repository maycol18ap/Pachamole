# Informe académico reproducible y limitaciones — Tarea `[F7-03]`

- **ID de planificación:** F7-03 (Issue `#70`, Fase F7, Área: `ml`, Prioridad: P1)
- **Dependencias:** F7-02
- **Semilla fija:** `SEED = 42`
- **Tipo de datos:** Sintéticos (`tipo_dato = "sintetico"`, sin personas reales)

---

## 1. Reproducibilidad y entorno

- **Ejecución desde cero:**
  1. Generar dataset: `python src/generate_dataset.py --seed 42` (`1500` filas generadas en `ml/data/synthetic/demand_data.csv`)
  2. Evaluar modelo temporal: `python src/evaluacion_temporal.py`
  3. Ejecutar pruebas: `python -m pytest -v` (`7 passed`)
- **Versiones del entorno:**
  - Python: `3.13.15` (Windows / `win32`)
  - `numpy`: `2.5.3`
  - `pandas`: `3.0.6`
  - `scikit-learn`: `1.9.1`
  - `pytest`: `9.2.0`

---

## 2. Resultados de evaluación temporal (`F7-02`)

- **División temporal (`train/test`):** corte cronológico sin mezcla aleatoria (`80 %` train / `20 %` test).
  - **Train hasta:** `2026-11-17 23:00:00` (`1197` filas)
  - **Test desde:** `2026-11-18 00:00:00` (`300` filas)
- **Métricas globales (`alpha = 1.0`):**
  - **Baseline (`MAE` / `RMSE`):** `3.2600` / `4.3696`
  - **Modelo (`MAE` / `RMSE`):** `2.0574` / `2.7169`
- **Métricas e interpretación por universidad (`alpha = 1.0`):**
  - **UCEBOL (`n=100`):** Baseline `MAE = 3.2700`, `RMSE = 4.5177` | Modelo `MAE = 1.9799`, `RMSE = 2.7981` — Error promedio de `1.98` pedidos (`MAE`) y `2.80` (`RMSE`); el modelo reduce el `MAE` en `1.29` pedidos frente al *baseline*, con `0.82` de diferencia entre `RMSE` y `MAE` por picos horarios.
  - **UDI (`n=100`):** Baseline `MAE = 3.4400`, `RMSE = 4.6130` | Modelo `MAE = 2.1019`, `RMSE = 2.6612` — Error promedio de `2.10` pedidos (`MAE`) y `2.66` (`RMSE`); el modelo reduce el `MAE` en `1.34` pedidos frente al *baseline*, con `0.56` de diferencia entre `RMSE` y `MAE` por picos horarios.
  - **Univalle (`n=100`):** Baseline `MAE = 3.0700`, `RMSE = 3.9484` | Modelo `MAE = 2.0904`, `RMSE = 2.6896` — Error promedio de `2.09` pedidos (`MAE`) y `2.69` (`RMSE`); el modelo reduce el `MAE` en `0.98` pedidos frente al *baseline*, con `0.60` de diferencia entre `RMSE` y `MAE` por picos horarios.

---

## 3. Prueba negativa: caso donde el modelo no supera al baseline

- **Comando ejecutado:** `python src/evaluacion_temporal.py --alpha 100000.0`
- **Resultado global:** el *baseline* obtiene `MAE = 3.2600` y `RMSE = 4.3696`, mientras que el modelo `Ridge` sobre-regularizado empeora a `MAE = 3.6670` y `RMSE = 4.7257`.
- **Resultados por universidad (`n=100` cada una):**
  - **UCEBOL:** Baseline `MAE = 3.2700`, `RMSE = 4.5177` vs. Modelo `MAE = 3.5227`, `RMSE = 4.7432` (empeora el `MAE` en `0.25` pedidos).
  - **UDI:** Baseline `MAE = 3.4400`, `RMSE = 4.6130` vs. Modelo `MAE = 3.7275`, `RMSE = 4.6492` (empeora el `MAE` en `0.29` pedidos).
  - **Univalle:** Baseline `MAE = 3.0700`, `RMSE = 3.9484` vs. Modelo `MAE = 3.7509`, `RMSE = 4.7837` (empeora el `MAE` en `0.68` pedidos).
- **Explicación:** al aplicar una penalización `alpha` excesivamente alta (`100000.0`), los coeficientes del modelo quedan fuertemente encogidos hacia valores cercanos a la media global y pierden capacidad para ajustar el efecto del rezago horario (`lag_1_pedidos`) y las diferencias entre franjas y universidades, quedando por debajo del *baseline* ingenuo.

---

## 4. Limitaciones y validez

- **No valida demanda real:** este estudio utiliza exclusivamente datos sintéticos generados bajo supuestos de simulación (`SEED = 42`) y **no afirma validez predictiva sobre demanda real** en operaciones de Pachamole ni sobre comportamiento real de clientes.
- **Limitaciones principales:** ausencia de datos históricos reales de ventas, estacionalidad real (exámenes, clima, eventos), y variables de catálogo/precios o promociones no modeladas en la serie base.