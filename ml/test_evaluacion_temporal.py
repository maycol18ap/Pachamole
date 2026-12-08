from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

from src.evaluacion_temporal import (
    evaluar_modelo_temporal,
    preparar_datos_temporales,
)
from src.generate_dataset import generar_dataset


def test_division_temporal_sin_solapamiento() -> None:
    """Verifica que todo el tramo de prueba ocurra después del tramo de entrenamiento."""
    df = generar_dataset(seed=42, periods=120, output_path=None)
    res = evaluar_modelo_temporal(df, train_ratio=0.8, alpha=1.0)
    g = res["global"]
    assert pd.to_datetime(g["fecha_fin_train"]) < pd.to_datetime(g["fecha_inicio_test"])


def test_metricas_y_interpretacion_por_universidad() -> None:
    """Verifica MAE y RMSE por cada universidad simulada."""
    df = generar_dataset(seed=42, periods=120, output_path=None)
    res = evaluar_modelo_temporal(df, train_ratio=0.8, alpha=1.0)
    unis = {item["universidad"] for item in res["por_universidad"]}
    assert unis == {"UDI", "Univalle", "UCEBOL"}

    for item in res["por_universidad"]:
        assert item["baseline_mae"] >= 0.0
        assert item["baseline_rmse"] >= 0.0
        assert item["modelo_mae"] >= 0.0
        assert item["modelo_rmse"] >= 0.0
        assert len(str(item["interpretacion"])) > 0


def test_prueba_negativa_leakage_por_escalado_global_y_variable_futura() -> None:
    """
    Prueba negativa / control de leakage:
    1) Ajustar StandardScaler sobre train+test filtra información de test hacia el escalado.
    2) Incluir el objetivo futuro (shift(-1)) como feature crea fuga temporal artificial.
    """
    preparado = preparar_datos_temporales(generar_dataset(seed=42, periods=100, output_path=None))

    # Caso 1: escalado solo en train vs escalado con fuga usando todo el dataset
    split_idx = int(len(preparado) * 0.8)
    train_vals = preparado.iloc[:split_idx][["lag_1_pedidos"]].to_numpy()
    test_vals = preparado.iloc[split_idx:][["lag_1_pedidos"]].to_numpy()

    scaler_limpio = StandardScaler().fit(train_vals)
    test_limpio = scaler_limpio.transform(test_vals)

    scaler_con_leakage = StandardScaler().fit(np.vstack([train_vals, test_vals]))
    test_con_leakage = scaler_con_leakage.transform(test_vals)

    assert not np.allclose(test_limpio, test_con_leakage)

    # Caso 2: variable futura (target desplazado hacia atrás) correlacionada con el objetivo actual
    con_futuro = preparado.copy()
    con_futuro["futuro_target"] = con_futuro.groupby("universidad")["volumen_pedidos"].shift(-1)
    con_futuro = con_futuro.dropna(subset=["futuro_target"])
    corr_futura = con_futuro["futuro_target"].corr(con_futuro["volumen_pedidos"])
    assert not np.isnan(corr_futura)