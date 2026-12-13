from __future__ import annotations

import argparse
import json
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from .evaluacion_temporal import DEFAULT_ALPHA, DEFAULT_TRAIN_RATIO, evaluar_tramo_prueba
from .generate_dataset import SEED, generar_dataset

DEFAULT_OUTPUT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "admin" / "demand-simulation.json"
TIME_ZONE = ZoneInfo("America/La_Paz")
DECIMALS = 10


def fecha_local(fecha: datetime) -> str:
    return fecha.replace(tzinfo=TIME_ZONE).isoformat()


def resumir_metricas(evaluacion: dict) -> dict:
    return {
        "sampleCount": evaluacion["n_test"],
        "baseline": {
            "mae": round(evaluacion["baseline_mae"], DECIMALS),
            "rmse": round(evaluacion["baseline_rmse"], DECIMALS),
        },
        "ridge": {
            "mae": round(evaluacion["modelo_mae"], DECIMALS),
            "rmse": round(evaluacion["modelo_rmse"], DECIMALS),
        },
    }


def exportar_simulacion(destino: Path) -> None:
    datos = generar_dataset(seed=SEED, output_path=None)
    metricas, prueba = evaluar_tramo_prueba(datos, train_ratio=DEFAULT_TRAIN_RATIO, alpha=DEFAULT_ALPHA)
    filas = [
        {
            "dateTime": fecha_local(fila.dt),
            "university": fila.universidad,
            "observed": int(fila.volumen_pedidos),
            "baseline": int(fila.prediccion_baseline),
            "ridge": round(float(fila.prediccion_ridge), DECIMALS),
        }
        for fila in prueba.itertuples(index=False)
    ]
    resultado = {
        "experiment": "F7-03",
        "dataType": "sintetico",
        "timeZone": TIME_ZONE.key,
        "configuration": {
            "seed": SEED,
            "trainRatio": DEFAULT_TRAIN_RATIO,
            "alpha": DEFAULT_ALPHA,
            "trainEndAt": fecha_local(datetime.fromisoformat(metricas["global"]["fecha_fin_train"])),
        },
        "testPeriod": {"startAt": filas[0]["dateTime"], "endAt": filas[-1]["dateTime"]},
        "metrics": {
            "global": resumir_metricas(metricas["global"]),
            "byUniversity": {
                evaluacion["universidad"]: resumir_metricas(evaluacion)
                for evaluacion in metricas["por_universidad"]
            },
        },
        "rows": filas,
    }
    serializado = json.dumps(resultado, ensure_ascii=False, allow_nan=False, indent=2)
    destino.write_text(serializado + "\n", encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Exporta el tramo de prueba sintético de F7 para Estadísticas.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Ruta del JSON de salida.")
    args = parser.parse_args()
    exportar_simulacion(args.output)
    print(f"Archivo generado: {args.output}")


if __name__ == "__main__":
    main()
