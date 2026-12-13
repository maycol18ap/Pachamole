import json
from math import fsum, sqrt

import pandas as pd
import pytest

from src.evaluacion_temporal import DEFAULT_DATA_PATH, evaluar_modelo_temporal
from src.exportar_simulacion import DEFAULT_OUTPUT, exportar_simulacion


def test_exportacion_reproduce_el_tramo_publicado(tmp_path):
    destino = tmp_path / "simulacion.json"
    exportar_simulacion(destino)
    assert destino.read_text(encoding="utf-8") == DEFAULT_OUTPUT.read_text(encoding="utf-8")


def test_metricas_calculadas_desde_las_filas_coinciden_con_f7():
    simulacion = json.loads(DEFAULT_OUTPUT.read_text(encoding="utf-8"))
    datos = pd.read_csv(DEFAULT_DATA_PATH)
    evaluacion = evaluar_modelo_temporal(datos, train_ratio=0.8, alpha=1.0)
    filas = simulacion["rows"]
    assert simulacion["dataType"] == "sintetico"
    assert simulacion["timeZone"] == "America/La_Paz"
    assert simulacion["configuration"] == {
        "seed": 42, "trainRatio": 0.8, "alpha": 1.0,
        "trainEndAt": "2026-11-17T23:00:00-04:00",
    }
    assert simulacion["testPeriod"] == {
        "startAt": "2026-11-18T00:00:00-04:00", "endAt": "2026-11-22T03:00:00-04:00",
    }
    assert len(filas) == 300

    datos = datos.sort_values(["fecha_hora", "universidad"])
    datos["previo"] = datos.groupby("universidad")["volumen_pedidos"].shift(1)
    tramo = datos.loc[datos["fecha_hora"] >= evaluacion["global"]["fecha_inicio_test"]]
    assert [(fila["dateTime"], fila["university"], fila["observed"], fila["baseline"]) for fila in filas] == [
        (fecha.replace(" ", "T") + "-04:00", universidad, real, previo)
        for fecha, universidad, real, previo in tramo[["fecha_hora", "universidad", "volumen_pedidos", "previo"]]
        .itertuples(index=False, name=None)
    ]

    def comparar(grupo, exportadas, referencia):
        cantidad = len(grupo)
        assert cantidad == exportadas["sampleCount"] == referencia["n_test"]
        for modelo, clave_original in [("baseline", "baseline"), ("ridge", "modelo")]:
            errores = [fila[modelo] - fila["observed"] for fila in grupo]
            calculadas = {
                "mae": fsum(abs(error) for error in errores) / cantidad,
                "rmse": sqrt(fsum(error ** 2 for error in errores) / cantidad),
            }
            for metrica, valor in calculadas.items():
                assert valor == pytest.approx(exportadas[modelo][metrica], abs=1e-9, rel=0)
                assert valor == pytest.approx(referencia[f"{clave_original}_{metrica}"], abs=1e-9, rel=0)

    comparar(filas, simulacion["metrics"]["global"], evaluacion["global"])
    for referencia in evaluacion["por_universidad"]:
        universidad = referencia["universidad"]
        grupo = [fila for fila in filas if fila["university"] == universidad]
        comparar(grupo, simulacion["metrics"]["byUniversity"][universidad], referencia)
