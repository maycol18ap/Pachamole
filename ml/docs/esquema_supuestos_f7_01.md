# Esquema y supuestos de datos sintéticos — Tarea `[F7-01]`

- **ID de planificación:** F7-01 (Issue `#68`, Fase F7, Área: `ml`, Prioridad: P0)[cite: 3]
- **Dependencias:** F0-02[cite: 3]
- **Archivo generador:** `ml/src/generate_dataset.py`
- **Archivo de salida:** `ml/data/synthetic/demand_data.csv`[cite: 3, 4]
- **Semilla fija por defecto:** `SEED = 42`[cite: 3]

---

## 1. Privacidad y ausencia de personas reales

- El dataset es **100 % sintético** (`tipo_dato = "sintetico"`) y **no contiene información de personas reales** (no hay nombres, correos, teléfonos, documentos de identidad, direcciones ni identificadores de clientes reales)[cite: 3].
- Los valores corresponden a simulaciones agregadas por hora y universidad para fines académicos[cite: 3].

---

## 2. Esquema del dataset (`demand_data.csv`)

| Columna | Tipo | Valores / Rango | Descripción |
| :--- | :--- | :--- | :--- |
| `fecha_hora` | `string` (ISO datetime) | `2026-11-01 08:00:00` en adelante (`freq="h"`) | Marca de tiempo horaria de la simulación |
| `dia_semana` | `string` | `Monday` .. `Sunday` | Nombre del día de la semana derivado de `fecha_hora` |
| `universidad` | `string` | `UDI`, `Univalle`, `UCEBOL` | Universidad simulada |
| `franja_horaria` | `string` | `manana`, `tarde`, `noche` | Franja horaria según la hora del día |
| `volumen_pedidos` | `integer` | `>= 0` | Cantidad simulada de pedidos en la hora y universidad |
| `tipo_dato` | `string` | `sintetico` | Etiqueta que identifica el origen simulado del registro |

---

## 3. Supuestos de simulación

1. **Reproducibilidad:** se instancia `np.random.default_rng(seed)` con `seed = 42` por defecto; ejecutar el generador dos veces con la misma semilla produce exactamente el mismo dataset[cite: 3].
2. **Franjas horarias:**
   - `manana` (`7 <= hora < 12`): parámetro base `lam = 9.0`.
   - `tarde` (`12 <= hora < 18`): parámetro base `lam = 16.0` (mayor demanda simulada).
   - `noche` (resto de horas): parámetro base `lam = 6.0`.
3. **Efecto fin de semana:** si `dt.dayofweek >= 5` (sábado o domingo), `lam` se reduce al `60 %` (`lam * 0.6`), con un piso mínimo de `2.0`.
4. **Distribución de conteo:** cada `volumen_pedidos` se muestrea desde una distribución de Poisson (`rng.poisson(lam=lam)`).