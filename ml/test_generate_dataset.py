from __future__ import annotations

from pathlib import Path
import pandas as pd

from src.generate_dataset import (
    COLUMNAS_PII_PROHIBIDAS,
    SEED,
    generar_dataset,
)

COLUMNAS_ESPERADAS = [
    "fecha_hora",
    "dia_semana",
    "universidad",
    "franja_horaria",
    "volumen_pedidos",
    "tipo_dato",
]


def test_reproducibilidad_misma_semilla_produce_mismos_datos() -> None:
    """Prueba negativa / reproducibilidad: correr dos veces con la misma semilla da datos idénticos."""
    df_1 = generar_dataset(seed=SEED, periods=48, output_path=None)
    df_2 = generar_dataset(seed=SEED, periods=48, output_path=None)
    pd.testing.assert_frame_equal(df_1, df_2)


def test_semilla_distinta_cambia_volumen_pedidos() -> None:
    df_a = generar_dataset(seed=42, periods=48, output_path=None)
    df_b = generar_dataset(seed=123, periods=48, output_path=None)
    assert not df_a["volumen_pedidos"].equals(df_b["volumen_pedidos"])


def test_esquema_sin_personas_reales_y_valores_validos() -> None:
    df = generar_dataset(seed=SEED, periods=24, output_path=None)

    assert list(df.columns) == COLUMNAS_ESPERADAS
    columnas_minusculas = {col.lower() for col in df.columns}
    assert columnas_minusculas.isdisjoint(COLUMNAS_PII_PROHIBIDAS)

    assert len(df) == 24 * 3
    assert set(df["universidad"].unique()) == {"UDI", "Univalle", "UCEBOL"}
    assert set(df["franja_horaria"].unique()).issubset({"manana", "tarde", "noche"})
    assert (df["volumen_pedidos"] >= 0).all()
    assert (df["tipo_dato"] == "sintetico").all()


def test_escribe_csv_en_ruta_indicada(tmp_path: Path) -> None:
    salida = tmp_path / "demand_test.csv"
    generar_dataset(seed=SEED, periods=12, output_path=salida)

    assert salida.exists()
    cargado = pd.read_csv(salida, encoding="utf-8")
    assert len(cargado) == 12 * 3
    assert list(cargado.columns) == COLUMNAS_ESPERADAS