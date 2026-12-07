
import json
from datetime import date
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import tensorflow as tf
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import EnergyGeneration


BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = BASE_DIR / "models"

MODEL_PATH = MODEL_DIR / "gru_residual_v3.keras"
SCALER_PATH = MODEL_DIR / "residual_scaler_v3.pkl"
CONFIG_PATH = MODEL_DIR / "config_v3.json"

START_PERIOD = date(1987, 10, 1)


class ForecastError(Exception):
    """ข้อผิดพลาดในการพยากรณ์"""


@lru_cache(maxsize=1)
def load_forecast_assets():
    """โหลด GRU, Scaler และ Config เพียงครั้งเดียว"""

    for path in (MODEL_PATH, SCALER_PATH, CONFIG_PATH):
        if not path.exists():
            raise ForecastError(f"ไม่พบไฟล์โมเดล: {path.name}")

    with CONFIG_PATH.open(encoding="utf-8") as file:
        config = json.load(file)

    fuel_types = config["fuel_types"]
    window_size = config["window_size"]
    forecast_horizon = config["forecast_horizon"]

    if window_size != 12 or forecast_horizon != 12:
        raise ForecastError("Config ของโมเดลไม่ตรงกับ GRU V3")

    if len(fuel_types) != 7:
        raise ForecastError("จำนวนประเภทเชื้อเพลิงไม่ถูกต้อง")

    model = tf.keras.models.load_model(
        MODEL_PATH,
        compile=False,
    )

    scaler = joblib.load(SCALER_PATH)

    if scaler.n_features_in_ != len(fuel_types):
        raise ForecastError("จำนวน Features ของ Scaler ไม่ตรงกับ Config")

    return model, scaler, config


def _next_month(value: date) -> date:
    if value.month == 12:
        return date(value.year + 1, 1, 1)

    return date(value.year, value.month + 1, 1)


def _load_generation_data(db: Session, fuel_types: list[str]):
    """ดึงข้อมูลและจัดเรียงเป็น Matrix ตามลำดับ Fuel Types ของ V3"""

    rows = db.scalars(
        select(EnergyGeneration)
        .where(EnergyGeneration.period >= START_PERIOD)
        .order_by(EnergyGeneration.period)
    ).all()

    if not rows:
        raise ForecastError("ไม่พบข้อมูลการผลิตพลังงาน")

    monthly_data = {}

    for row in rows:
        if row.fuel_type not in fuel_types:
            continue

        if row.period not in monthly_data:
            monthly_data[row.period] = {}

        if row.fuel_type in monthly_data[row.period]:
            raise ForecastError(
                f"พบข้อมูลซ้ำ: {row.period} / {row.fuel_type}"
            )

        monthly_data[row.period][row.fuel_type] = float(
            row.quantity_gwh
        )

    periods = sorted(monthly_data)

    if not periods or periods[0] != START_PERIOD:
        raise ForecastError("ข้อมูลเริ่มต้นไม่ตรงกับ Dataset V3")

    # ตรวจสอบความต่อเนื่องของข้อมูลรายเดือน
    expected_periods = []
    current = periods[0]

    while current <= periods[-1]:
        expected_periods.append(current)
        current = _next_month(current)

    if periods != expected_periods:
        raise ForecastError("พบเดือนที่ขาดหายใน Dataset")

    # ตรวจสอบว่าทุกเดือนมีข้อมูลครบทั้ง 7 เชื้อเพลิง
    matrix = []

    for period in periods:
        month_data = monthly_data[period]

        missing = [
            fuel for fuel in fuel_types
            if fuel not in month_data
        ]

        if missing:
            raise ForecastError(
                f"ข้อมูล {period} ขาดเชื้อเพลิง: {', '.join(missing)}"
            )

        matrix.append([
            month_data[fuel]
            for fuel in fuel_types
        ])

    data = np.asarray(matrix, dtype="float32")

    if not np.isfinite(data).all():
        raise ForecastError("พบค่า NaN หรือ Infinity ใน Dataset")

    return periods, data


def generate_forecast(db: Session) -> dict:
    """พยากรณ์พลังงาน 12 เดือนด้วย GRU Residual V3"""

    model, scaler, config = load_forecast_assets()

    fuel_types = config["fuel_types"]
    window_size = config["window_size"]
    forecast_horizon = config["forecast_horizon"]

    periods, data = _load_generation_data(db, fuel_types)

    if len(data) < 24:
        raise ForecastError("ข้อมูลย้อนหลังไม่เพียงพอสำหรับ GRU V3")

    # 1. คำนวณ Residual ตามกระบวนการฝึก V3
    residual = data[12:] - data[:-12]

    # 2. ใช้ Residual ย้อนหลัง 12 เดือน
    residual_history = residual[-window_size:]

    # 3. Scale ด้วย Scaler ที่ฝึกไว้แล้ว
    input_scaled = scaler.transform(residual_history)

    X = input_scaled.reshape(
        1,
        window_size,
        len(fuel_types),
    ).astype("float32")

    # 4. ทำนาย Residual ล่วงหน้า 12 เดือน
    predicted_scaled = model.predict(X, verbose=0)

    predicted_residual = scaler.inverse_transform(
        predicted_scaled.reshape(-1, len(fuel_types))
    ).reshape(forecast_horizon, len(fuel_types))

    # 5. Seasonal Naive = ข้อมูลจริง 12 เดือนล่าสุด
    baseline = data[-forecast_horizon:]

    # 6. Hybrid Forecast = Seasonal Naive + GRU Residual
    forecast = np.maximum(
        baseline + predicted_residual,
        0,
    )

    # 7. สร้างผลลัพธ์รายเดือน
    results = []
    last_period = periods[-1]

    for i in range(forecast_horizon):
        forecast_period = last_period

        for _ in range(i + 1):
            forecast_period = _next_month(forecast_period)

        fuel_results = {}

        for j, fuel in enumerate(fuel_types):
            fuel_results[fuel] = {
                "baseline_gwh": round(float(baseline[i, j]), 2),
                "predicted_residual_gwh": round(
                    float(predicted_residual[i, j]), 2
                ),
                "forecast_gwh": round(float(forecast[i, j]), 2),
            }

        results.append({
            "period": forecast_period.strftime("%Y-%m"),
            "total_gwh": round(float(np.sum(forecast[i])), 2),
            "fuels": fuel_results,
        })

    return {
        "model_name": config["model_name"],
        "strategy": config["forecast_strategy"],
        "unit": "GWh",
        "last_actual_period": last_period.strftime("%Y-%m"),
        "forecast_horizon": forecast_horizon,
        "fuel_types": fuel_types,
        "forecasts": results,
    }
