from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src import evaluacion_temporal
from src.generate_dataset import generar_dataset


@pytest.fixture
def demanda_horaria_desordenada() -> pd.DataFrame:
    return pd.DataFrame(
        [
            ("2026-11-01 11:00:00", "UDI", "manana", 80),
            ("2026-11-01 09:00:00", "UCEBOL", "manana", 12),
            ("2026-11-01 12:00:00", "UCEBOL", "tarde", 129),
            ("2026-11-01 10:00:00", "UDI", "manana", 5),
            ("2026-11-01 11:00:00", "UCEBOL", "manana", 120),
            ("2026-11-01 09:00:00", "UDI", "manana", 2),
            ("2026-11-01 12:00:00", "UDI", "tarde", 85),
            ("2026-11-01 10:00:00", "UCEBOL", "manana", 20),
        ],
        columns=["fecha_hora", "universidad", "franja_horaria", "volumen_pedidos"],
    ).assign(dia_semana="Sunday")


def test_division_temporal_sin_solapamiento() -> None:
    """Verifica que todo el tramo de prueba ocurra después del tramo de entrenamiento."""
    df = generar_dataset(seed=42, periods=120, output_path=None)
    res = evaluacion_temporal.evaluar_modelo_temporal(df, train_ratio=0.8, alpha=1.0)
    g = res["global"]
    assert pd.to_datetime(g["fecha_fin_train"]) < pd.to_datetime(g["fecha_inicio_test"])


def test_metricas_y_interpretacion_por_universidad() -> None:
    """Verifica MAE y RMSE por cada universidad simulada."""
    df = generar_dataset(seed=42, periods=120, output_path=None)
    res = evaluacion_temporal.evaluar_modelo_temporal(df, train_ratio=0.8, alpha=1.0)
    unis = {item["universidad"] for item in res["por_universidad"]}
    assert unis == {"UDI", "Univalle", "UCEBOL"}

    for item in res["por_universidad"]:
        assert item["baseline_mae"] >= 0.0
        assert item["baseline_rmse"] >= 0.0
        assert item["modelo_mae"] >= 0.0
        assert item["modelo_rmse"] >= 0.0
        assert len(str(item["interpretacion"])) > 0


def test_rezago_usa_la_hora_anterior_de_la_misma_universidad(
    demanda_horaria_desordenada: pd.DataFrame,
) -> None:
    preparado = evaluacion_temporal.preparar_datos_temporales(demanda_horaria_desordenada)
    rezagos = preparado.set_index(["universidad", "fecha_hora"])["lag_1_pedidos"]

    assert rezagos.to_dict() == {
        ("UDI", "2026-11-01 10:00:00"): 2.0,
        ("UDI", "2026-11-01 11:00:00"): 5.0,
        ("UDI", "2026-11-01 12:00:00"): 80.0,
        ("UCEBOL", "2026-11-01 10:00:00"): 12.0,
        ("UCEBOL", "2026-11-01 11:00:00"): 20.0,
        ("UCEBOL", "2026-11-01 12:00:00"): 120.0,
    }
    resultado = evaluacion_temporal.evaluar_modelo_temporal(
        demanda_horaria_desordenada, train_ratio=2 / 3
    )
    # A las 12:00, el baseline usa 80 y 120 para pronosticar 85 y 129.
    assert resultado["global"]["baseline_mae"] == 7.0


def test_preprocesador_se_ajusta_solo_con_entrenamiento(
    demanda_horaria_desordenada: pd.DataFrame, monkeypatch: pytest.MonkeyPatch
) -> None:
    modelo = evaluacion_temporal.construir_modelo_regresion()
    monkeypatch.setattr(evaluacion_temporal, "construir_modelo_regresion", lambda alpha: modelo)

    evaluacion_temporal.evaluar_modelo_temporal(demanda_horaria_desordenada, train_ratio=2 / 3)

    preprocesador = modelo.named_steps["prep"]
    escalador = preprocesador.named_transformers_["num"]
    codificador = preprocesador.named_transformers_["cat"]

    # El set de prueba tiene rezagos de 80 y 120 y es el único con franja "tarde".
    assert escalador.n_samples_seen_ == 4
    np.testing.assert_allclose(escalador.mean_, [9.75])
    assert [categorias.tolist() for categorias in codificador.categories_] == [
        ["Sunday"],
        ["UCEBOL", "UDI"],
        ["manana"],
    ]
