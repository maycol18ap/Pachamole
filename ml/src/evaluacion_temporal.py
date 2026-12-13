from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

BASE_DIR = Path(__file__).resolve().parents[1]
DEFAULT_DATA_PATH = BASE_DIR / "data" / "synthetic" / "demand_data.csv"
DEFAULT_TRAIN_RATIO = 0.8
DEFAULT_ALPHA = 1.0

TARGET_COL = "volumen_pedidos"
LAG_COL = "lag_1_pedidos"
NUM_FEATURES = [LAG_COL]
CAT_FEATURES = ["dia_semana", "universidad", "franja_horaria"]


def preparar_datos_temporales(df: pd.DataFrame) -> pd.DataFrame:
    """Ordena cronológicamente y calcula el rezago inmediato anterior por universidad."""
    datos = df.copy()
    datos["dt"] = pd.to_datetime(datos["fecha_hora"])
    datos = datos.sort_values(["universidad", "dt"]).reset_index(drop=True)

    # Rezago estrictamente pasado (t - 1) dentro de cada universidad; evita mirar el futuro
    datos[LAG_COL] = datos.groupby("universidad")[TARGET_COL].shift(1)
    datos = datos.dropna(subset=[LAG_COL]).copy()
    datos[LAG_COL] = datos[LAG_COL].astype(float)

    datos = datos.sort_values(["dt", "universidad"]).reset_index(drop=True)
    return datos


def dividir_temporalmente(
    df_preparado: pd.DataFrame,
    train_ratio: float = DEFAULT_TRAIN_RATIO,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Divide en train y test por corte cronológico (sin mezcla aleatoria)."""
    if not (0.0 < train_ratio < 1.0):
        raise ValueError("train_ratio debe estar entre 0 y 1.")

    fechas_unicas = sorted(df_preparado["dt"].unique())
    indice_corte = max(1, min(len(fechas_unicas) - 1, int(len(fechas_unicas) * train_ratio)))
    fecha_corte = fechas_unicas[indice_corte]

    train_df = df_preparado[df_preparado["dt"] < fecha_corte].copy()
    test_df = df_preparado[df_preparado["dt"] >= fecha_corte].copy()
    return train_df, test_df


def construir_modelo_regresion(alpha: float = DEFAULT_ALPHA) -> Pipeline:
    """Construye un pipeline de preprocesamiento + regresión Ridge (sin leakage)."""
    preprocesador = ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUM_FEATURES),
            ("cat", OneHotEncoder(handle_unknown="ignore"), CAT_FEATURES),
        ]
    )
    return Pipeline(
        steps=[
            ("prep", preprocesador),
            ("reg", Ridge(alpha=alpha)),
        ]
    )


def interpretar_universidad(
    universidad: str,
    baseline_mae: float,
    baseline_rmse: float,
    modelo_mae: float,
    modelo_rmse: float,
) -> str:
    """Genera una interpretación breve del error absoluto y cuadrático por universidad."""
    diff_mae = baseline_mae - modelo_mae
    if diff_mae > 0:
        comparacion = f"El modelo reduce el MAE en {diff_mae:.2f} pedidos frente al baseline."
    elif diff_mae < 0:
        comparacion = f"El modelo empeora el MAE en {abs(diff_mae):.2f} pedidos frente al baseline."
    else:
        comparacion = "El modelo empata en MAE con el baseline."

    diferencia_rmse_mae = modelo_rmse - modelo_mae
    return (
        f"{universidad}: MAE de {modelo_mae:.2f} pedidos y RMSE de {modelo_rmse:.2f} pedidos. "
        f"{comparacion} La diferencia entre RMSE y MAE es de {diferencia_rmse_mae:.2f} pedidos. "
        "El RMSE da más peso a los errores grandes."
    )


def evaluar_tramo_prueba(
    df: pd.DataFrame,
    train_ratio: float = DEFAULT_TRAIN_RATIO,
    alpha: float = DEFAULT_ALPHA,
) -> tuple[dict[str, object], pd.DataFrame]:
    """Devuelve las métricas y las predicciones del mismo tramo de prueba."""
    preparado = preparar_datos_temporales(df)
    train_df, test_df = dividir_temporalmente(preparado, train_ratio=train_ratio)

    features_cols = NUM_FEATURES + CAT_FEATURES
    X_train, y_train = train_df[features_cols], train_df[TARGET_COL]
    X_test, y_test = test_df[features_cols], test_df[TARGET_COL]

    # Baseline: predecir el volumen inmediatamente anterior (t - 1) en la misma universidad
    y_pred_baseline = test_df[LAG_COL].to_numpy(dtype=float)

    modelo = construir_modelo_regresion(alpha=alpha)
    modelo.fit(X_train, y_train)
    y_pred_modelo = np.clip(modelo.predict(X_test), a_min=0.0, a_max=None)

    global_metrics = {
        "n_train": int(len(train_df)),
        "n_test": int(len(test_df)),
        "fecha_fin_train": str(train_df["dt"].max()),
        "fecha_inicio_test": str(test_df["dt"].min()),
        "baseline_mae": float(mean_absolute_error(y_test, y_pred_baseline)),
        "baseline_rmse": float(root_mean_squared_error(y_test, y_pred_baseline)),
        "modelo_mae": float(mean_absolute_error(y_test, y_pred_modelo)),
        "modelo_rmse": float(root_mean_squared_error(y_test, y_pred_modelo)),
    }

    por_universidad: list[dict[str, object]] = []
    for uni, grupo in test_df.groupby("universidad", sort=False):
        idx = grupo.index
        y_u = y_test.loc[idx].to_numpy(dtype=float)
        base_u = test_df.loc[idx, LAG_COL].to_numpy(dtype=float)

        # Predicción del modelo solo para las filas de esta universidad
        mask_pos = (test_df["universidad"] == uni).to_numpy()
        mod_u = y_pred_modelo[mask_pos]

        b_mae = float(mean_absolute_error(y_u, base_u))
        b_rmse = float(root_mean_squared_error(y_u, base_u))
        m_mae = float(mean_absolute_error(y_u, mod_u))
        m_rmse = float(root_mean_squared_error(y_u, mod_u))

        por_universidad.append(
            {
                "universidad": str(uni),
                "n_test": int(len(y_u)),
                "baseline_mae": b_mae,
                "baseline_rmse": b_rmse,
                "modelo_mae": m_mae,
                "modelo_rmse": m_rmse,
                "interpretacion": interpretar_universidad(str(uni), b_mae, b_rmse, m_mae, m_rmse),
            }
        )

    metricas = {
        "global": global_metrics,
        "por_universidad": por_universidad,
    }
    filas = test_df[["dt", "universidad", TARGET_COL]].assign(
        prediccion_baseline=y_pred_baseline,
        prediccion_ridge=y_pred_modelo,
    )
    return metricas, filas


def evaluar_modelo_temporal(
    df: pd.DataFrame,
    train_ratio: float = DEFAULT_TRAIN_RATIO,
    alpha: float = DEFAULT_ALPHA,
) -> dict[str, object]:
    """Compara baseline y Ridge con un corte temporal y desglosa las métricas."""
    metricas, _ = evaluar_tramo_prueba(df, train_ratio=train_ratio, alpha=alpha)
    return metricas


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Evaluación temporal de baseline vs regresión para Pachamole (F7-02)."
    )
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA_PATH, help="Ruta al CSV sintético.")
    parser.add_argument("--train-ratio", type=float, default=DEFAULT_TRAIN_RATIO, help="Proporción temporal de train.")
    parser.add_argument("--alpha", type=float, default=DEFAULT_ALPHA, help="Regularización alpha de Ridge.")
    args = parser.parse_args()

    df = pd.read_csv(args.data, encoding="utf-8")
    resultado = evaluar_modelo_temporal(df, train_ratio=args.train_ratio, alpha=args.alpha)

    g = resultado["global"]
    print("=== EVALUACIÓN TEMPORAL (F7-02) ===")
    print(f"Train hasta: {g['fecha_fin_train']} ({g['n_train']} filas)")
    print(f"Test desde:  {g['fecha_inicio_test']} ({g['n_test']} filas)")
    print(
        f"Global -> Baseline MAE={g['baseline_mae']:.4f}, RMSE={g['baseline_rmse']:.4f} | "
        f"Modelo MAE={g['modelo_mae']:.4f}, RMSE={g['modelo_rmse']:.4f}"
    )

    print("\n=== MÉTRICAS E INTERPRETACIÓN POR UNIVERSIDAD ===")
    for item in resultado["por_universidad"]:
        print(
            f"- {item['universidad']} (n={item['n_test']}): "
            f"Baseline MAE={item['baseline_mae']:.4f}, RMSE={item['baseline_rmse']:.4f} | "
            f"Modelo MAE={item['modelo_mae']:.4f}, RMSE={item['modelo_rmse']:.4f}"
        )
        print(f"  Interpretación: {item['interpretacion']}")


if __name__ == "__main__":
    main()
