from collections import defaultdict
from datetime import date
from collections import defaultdict
from datetime import date
from sqlalchemy import func, select

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import EnergyGeneration
from app.forecast_service import ForecastError, generate_forecast


# เกณฑ์ความเสี่ยงที่กำหนดสำหรับโครงการ
THRESHOLDS = {
    "fuel_dependency": {
        "low": 30.0,
        "medium": 50.0,
    },
    "energy_concentration": {
        "low": 0.15,
        "medium": 0.25,
    },
    "imported_energy_share": {
        "low": 10.0,
        "medium": 20.0,
    },
}

RISK_ORDER = {
    "Low": 1,
    "Medium": 2,
    "High": 3,
}


class RiskError(Exception):
    """ข้อผิดพลาดในการวิเคราะห์ความเสี่ยง"""


def _parse_period(period: str):
    """รองรับ YYYY และ YYYY-MM"""

    try:
        if len(period) == 4:
            year = int(period)
            start = date(year, 1, 1)
            end = date(year + 1, 1, 1)
            return start, end, "annual"

        if len(period) == 7:
            year, month = map(int, period.split("-"))
            start = date(year, month, 1)

            if month == 12:
                end = date(year + 1, 1, 1)
            else:
                end = date(year, month + 1, 1)

            return start, end, "monthly"

    except (ValueError, TypeError):
        pass

    raise RiskError("รูปแบบ period ไม่ถูกต้อง ใช้ YYYY หรือ YYYY-MM")


def _previous_month(value: date) -> date:
    if value.month == 1:
        return date(value.year - 1, 12, 1)

    return date(value.year, value.month - 1, 1)


def _risk_level(value: float, low: float, medium: float) -> str:
    if value < low:
        return "Low"

    if value <= medium:
        return "Medium"

    return "High"


def _overall_level(levels: list[str]) -> str:
    if not levels:
        return "Low"

    return max(levels, key=lambda level: RISK_ORDER[level])


def _calculate_indicators(fuel_totals: dict[str, float]) -> dict:
    total = sum(fuel_totals.values())

    if total <= 0:
        raise RiskError("ไม่สามารถคำนวณความเสี่ยงได้ เนื่องจากไม่มีปริมาณพลังงาน")

    shares = {
        fuel: quantity / total * 100
        for fuel, quantity in fuel_totals.items()
    }

    top_fuel = max(shares, key=shares.get)
    fuel_dependency = shares[top_fuel]

    hhi = sum(
        (quantity / total) ** 2
        for quantity in fuel_totals.values()
    )

    imported_share = shares.get("IMPORTED", 0.0)

    fuel_level = _risk_level(
        fuel_dependency,
        THRESHOLDS["fuel_dependency"]["low"],
        THRESHOLDS["fuel_dependency"]["medium"],
    )

    hhi_level = _risk_level(
        hhi,
        THRESHOLDS["energy_concentration"]["low"],
        THRESHOLDS["energy_concentration"]["medium"],
    )

    imported_level = _risk_level(
        imported_share,
        THRESHOLDS["imported_energy_share"]["low"],
        THRESHOLDS["imported_energy_share"]["medium"],
    )

    indicators = {
        "fuel_dependency": {
            "value": round(fuel_dependency, 2),
            "unit": "%",
            "dominant_fuel": top_fuel,
            "level": fuel_level,
        },
        "energy_concentration": {
            "value": round(hhi, 4),
            "unit": "HHI",
            "level": hhi_level,
        },
        "imported_energy_share": {
            "value": round(imported_share, 2),
            "unit": "%",
            "level": imported_level,
        },
    }

    overall = _overall_level([
        fuel_level,
        hhi_level,
        imported_level,
    ])

    return {
        "total_gwh": round(total, 2),
        "indicators": indicators,
        "overall_risk_level": overall,
    }


def _load_monthly_totals(
    db: Session,
    start: date,
    end: date,
) -> dict[date, dict[str, float]]:
    rows = db.scalars(
        select(EnergyGeneration)
        .where(
            EnergyGeneration.period >= start,
            EnergyGeneration.period < end,
        )
        .order_by(EnergyGeneration.period)
    ).all()

    monthly = defaultdict(lambda: defaultdict(float))

    for row in rows:
        monthly[row.period][row.fuel_type] += float(row.quantity_gwh)

    return {
        period: dict(fuels)
        for period, fuels in monthly.items()
    }


def _calculate_forecast_risk(db: Session) -> dict:
    forecast_data = generate_forecast(db)

    monthly_results = []
    distribution = {
        "Low": 0,
        "Medium": 0,
        "High": 0,
    }

    for item in forecast_data["forecasts"]:
        fuel_totals = {
            fuel: float(values["forecast_gwh"])
            for fuel, values in item["fuels"].items()
        }

        result = _calculate_indicators(fuel_totals)
        level = result["overall_risk_level"]

        distribution[level] += 1

        monthly_results.append({
            "period": item["period"],
            "total_gwh": result["total_gwh"],
            "overall_risk_level": level,
            "indicators": result["indicators"],
        })

    overall = _overall_level([
        item["overall_risk_level"]
        for item in monthly_results
    ])

    return {
        "model_name": forecast_data["model_name"],
        "last_actual_period": forecast_data["last_actual_period"],
        "forecast_horizon": forecast_data["forecast_horizon"],
        "overall_risk_level": overall,
        "risk_distribution": distribution,
        "monthly_results": monthly_results,
    }


def risk_analysis(db: Session, period: str) -> dict:
    """วิเคราะห์ความเสี่ยงย้อนหลัง แนวโน้ม และความเสี่ยงจาก Forecast"""

    start, end, period_type = _parse_period(period)

    # ข้อมูลของช่วงเวลาที่ผู้ใช้เลือก
    selected_data = _load_monthly_totals(db, start, end)

    if not selected_data:
        raise RiskError(f"ไม่พบข้อมูลพลังงานในช่วง {period}")

    selected_totals = defaultdict(float)

    for fuels in selected_data.values():
        for fuel, quantity in fuels.items():
            selected_totals[fuel] += quantity

    selected_result = _calculate_indicators(dict(selected_totals))

    # แนวโน้ม:
    # เลือกปี -> แสดงเดือนทั้งหมดที่มีข้อมูลในปีนั้น
    # เลือกเดือน -> แสดงย้อนหลัง 12 เดือน รวมเดือนที่เลือก
    if period_type == "annual":
        trend_start = start
        trend_end = end
    else:
        trend_start = start

        for _ in range(11):
            trend_start = _previous_month(trend_start)

        if start.month == 12:
            trend_end = date(start.year + 1, 1, 1)
        else:
            trend_end = date(start.year, start.month + 1, 1)

    trend_data = _load_monthly_totals(
        db,
        trend_start,
        trend_end,
    )

    trend = []

    for month in sorted(trend_data):
        result = _calculate_indicators(trend_data[month])

        trend.append({
            "period": month.strftime("%Y-%m"),
            "total_gwh": result["total_gwh"],
            "overall_risk_level": result["overall_risk_level"],
            "fuel_dependency_pct": result["indicators"]["fuel_dependency"]["value"],
            "energy_concentration_hhi": result["indicators"]["energy_concentration"]["value"],
            "imported_energy_share_pct": result["indicators"]["imported_energy_share"]["value"],
        })

    # คำนวณความเสี่ยงจาก Forecast 12 เดือน
    forecast_risk = _calculate_forecast_risk(db)

    return {
        "period": period,
        "period_type": period_type,
        "months_covered": len(selected_data),
        "total_gwh": selected_result["total_gwh"],
        "overall_risk_level": selected_result["overall_risk_level"],
        "indicators": selected_result["indicators"],
        "trend": trend,
        "forecast_risk": forecast_risk,
    }