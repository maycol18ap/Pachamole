from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd

# Semilla fija para reproducibilidad determinista
SEED = 42

BASE_DIR = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_PATH = BASE_DIR / "data" / "synthetic" / "demand_data.csv"

UNIVERSIDADES = ("UDI", "Univalle", "UCEBOL")
COLUMNAS_PII_PROHIBIDAS = {
    "nombre",
    "apellido",
    "correo",
    "email",
    "telefono",
    "celular",
    "ci",
    "dni",
    "direccion",
    "usuario",
    "user_id",
}


def clasificar_franja_horaria(hora: int) -> str:
    if 7 <= hora < 12:
        return "manana"
    if 12 <= hora < 18:
        return "tarde"
    return "noche"


def generar_dataset(
    seed: int = SEED,
    periods: int = 500,
    start: str = "2026-11-01 08:00:00",
    universidades: tuple[str, ...] = UNIVERSIDADES,
    output_path: Path | None = DEFAULT_OUTPUT_PATH,
) -> pd.DataFrame:
    """Genera un dataset sintético reproducible de demanda horaria sin datos personales."""
    rng = np.random.default_rng(seed)
    fechas = pd.date_range(start=start, periods=periods, freq="h")

    filas: list[dict[str, object]] = []
    for dt in fechas:
        franja_horaria = clasificar_franja_horaria(int(dt.hour))
        es_fin_de_semana = bool(dt.dayofweek >= 5)

        for universidad in universidades:
            if franja_horaria == "tarde":
                lam = 16.0
            elif franja_horaria == "manana":
                lam = 9.0
            else:
                lam = 6.0

            if es_fin_de_semana:
                lam = max(2.0, lam * 0.6)

            volumen_pedidos = int(rng.poisson(lam=lam))

            filas.append(
                {
                    "fecha_hora": dt.strftime("%Y-%m-%d %H:%M:%S"),
                    "dia_semana": dt.day_name(),
                    "universidad": universidad,
                    "franja_horaria": franja_horaria,
                    "volumen_pedidos": volumen_pedidos,
                    "tipo_dato": "sintetico",
                }
            )

    df = pd.DataFrame(filas)

    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        df.to_csv(output_path, index=False, encoding="utf-8")

    return df


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Generador reproducible de datos sintéticos para Pachamole (F7-01)."
    )
    parser.add_argument("--seed", type=int, default=SEED, help="Semilla aleatoria fija.")
    parser.add_argument("--periods", type=int, default=500, help="Cantidad de horas simuladas.")
    parser.add_argument("--start", type=str, default="2026-11-01 08:00:00", help="Fecha y hora inicial.")
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_PATH,
        help="Ruta del archivo CSV de salida.",
    )
    args = parser.parse_args()

    df = generar_dataset(
        seed=args.seed,
        periods=args.periods,
        start=args.start,
        output_path=args.output,
    )
    print(f"Archivo generado: {args.output}")
    print(f"Semilla utilizada: {args.seed}")
    print(f"Total de filas: {len(df)}")


if __name__ == "__main__":
    main()