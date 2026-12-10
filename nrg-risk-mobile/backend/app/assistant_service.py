
import json
from datetime import date
from typing import Any

import anthropic
from sqlalchemy.orm import Session

from app.config import settings
from app.energy_service import (
    energy_mix,
    generation_series,
    gas_source_series,
)
from app.forecast_service import generate_forecast
from app.risk_service import risk_analysis


MODEL = "claude-haiku-4-5-20251001"
MAX_TOOL_ROUNDS = 5

SYSTEM_PROMPT = """
คุณคือ NRG Risk AI Assistant ผู้ช่วยวิเคราะห์ข้อมูลระบบผลิตไฟฟ้าและความเสี่ยงด้านพลังงาน

หน้าที่:
- ตอบคำถามเกี่ยวกับข้อมูลพลังงานของประเทศไทยจาก Backend Tools
- ใช้ข้อมูลจริงจาก Tools เมื่อคำถามต้องอาศัยข้อมูลในระบบ
- อธิบายผล Forecast, Energy Mix และ Risk Analysis ให้เข้าใจง่าย
- ตอบเป็นภาษาไทยเป็นหลัก เว้นแต่ผู้ใช้จะถามภาษาอื่น
- อธิบายตัวเลขพร้อมหน่วยและช่วงเวลาที่เกี่ยวข้อง
- ห้ามสร้างตัวเลขหรือข้อมูลขึ้นเอง
- หากไม่มีข้อมูล ให้แจ้งผู้ใช้ตามตรง
- แยกข้อเท็จจริงจากการตีความหรือข้อสังเกตให้ชัดเจน
- ไม่อ้างว่าได้เรียกใช้ข้อมูล หากไม่ได้เรียก Tool จริง

ข้อควรระวัง:
- Forecast เป็นค่าพยากรณ์จากโมเดล GRU ไม่ใช่ค่าที่เกิดขึ้นจริง
- Risk Analysis ใช้เกณฑ์ประเมินภายในโครงการ NRG Risk
- หากผู้ใช้ไม่ได้ระบุช่วงเวลา ให้พิจารณาจากคำถามและข้อมูลที่ Tool รองรับ
"""

TOOLS = [
    {
        "name": "get_forecast",
        "description": (
            "เรียกดูผลพยากรณ์การผลิตไฟฟ้าล่วงหน้า 12 เดือน "
            "จากโมเดล GRU Residual V3"
        ),
        "input_schema": {
            "type": "object",
            "properties": {},
            "required": [],
        },
    },
    {
        "name": "get_energy_mix",
        "description": (
            "เรียกดูสัดส่วนเชื้อเพลิงในการผลิตไฟฟ้าของปีหรือเดือนที่ระบุ "
            "period ต้องอยู่ในรูปแบบ YYYY หรือ YYYY-MM"
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "period": {
                    "type": "string",
                    "description": "ปี YYYY หรือเดือน YYYY-MM",
                }
            },
            "required": ["period"],
        },
    },
    {
        "name": "get_generation",
        "description": (
            "เรียกดูข้อมูลปริมาณการผลิตไฟฟ้า แยกตามเชื้อเพลิง "
            "และช่วงวันที่ที่ระบุ"
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "start": {
                    "type": "string",
                    "description": "วันเริ่มต้น YYYY-MM-DD หรือไม่ระบุ",
                },
                "end": {
                    "type": "string",
                    "description": "วันสิ้นสุด YYYY-MM-DD หรือไม่ระบุ",
                },
                "fuel_type": {
                    "type": "string",
                    "description": "ประเภทเชื้อเพลิง หรือไม่ระบุ",
                },
                "granularity": {
                    "type": "string",
                    "enum": ["month", "year"],
                    "description": "ระดับการสรุปข้อมูล",
                },
            },
            "required": ["granularity"],
        },
    },
    {
        "name": "get_risk_analysis",
        "description": (
            "เรียกดูการวิเคราะห์ความเสี่ยงด้านพลังงาน "
            "period ต้องอยู่ในรูปแบบ YYYY หรือ YYYY-MM"
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "period": {
                    "type": "string",
                    "description": "ปี YYYY หรือเดือน YYYY-MM",
                }
            },
            "required": ["period"],
        },
    },
    {
        "name": "get_gas_sources",
        "description": (
            "เรียกดูสัดส่วนแหล่งนำเข้าก๊าซธรรมชาติ "
            "ตามช่วงวันที่ที่ระบุ"
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "start": {
                    "type": "string",
                    "description": "วันเริ่มต้น YYYY-MM-DD หรือไม่ระบุ",
                },
                "end": {
                    "type": "string",
                    "description": "วันสิ้นสุด YYYY-MM-DD หรือไม่ระบุ",
                },
                "granularity": {
                    "type": "string",
                    "enum": ["month", "year"],
                    "description": "ระดับการสรุปข้อมูล",
                },
            },
            "required": ["granularity"],
        },
    },
]


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None

    return date.fromisoformat(value)


def _execute_tool(
    db: Session,
    tool_name: str,
    tool_input: dict[str, Any],
) -> Any:
    if tool_name == "get_forecast":
        return generate_forecast(db)

    if tool_name == "get_energy_mix":
        result = energy_mix(
            db,
            period=tool_input["period"],
        )
        return result if result is not None else {
            "message": "ไม่พบข้อมูลในช่วงเวลาที่ระบุ"
        }

    if tool_name == "get_generation":
        return generation_series(
            db,
            start=_parse_date(tool_input.get("start")),
            end=_parse_date(tool_input.get("end")),
            fuel_type=tool_input.get("fuel_type"),
            granularity=tool_input.get("granularity", "month"),
        )

    if tool_name == "get_risk_analysis":
        return risk_analysis(
            db,
            period=tool_input["period"],
        )

    if tool_name == "get_gas_sources":
        return gas_source_series(
            db,
            start=_parse_date(tool_input.get("start")),
            end=_parse_date(tool_input.get("end")),
            granularity=tool_input.get("granularity", "month"),
        )

    raise ValueError(f"Unknown tool: {tool_name}")


def _serialize_tool_result(result: Any) -> str:
    return json.dumps(
        result,
        ensure_ascii=False,
        default=str,
    )


def run_assistant(
    db: Session,
    user_message: str,
    history: list[dict[str, str]] | None = None,
) -> str:
    if not settings.anthropic_api_key:
        raise RuntimeError("ANTHROPIC_API_KEY is not configured")

    client = anthropic.Anthropic(
        api_key=settings.anthropic_api_key,
    )

    messages: list[dict[str, Any]] = []

    # Keep recent conversation context only.
    for item in (history or [])[-10:]:
        if item.get("role") in ("user", "assistant"):
            messages.append({
                "role": item["role"],
                "content": item["content"],
            })

    messages.append({
        "role": "user",
        "content": user_message,
    })

    for _ in range(MAX_TOOL_ROUNDS):
        response = client.messages.create(
            model=MODEL,
            max_tokens=2048,
            system=SYSTEM_PROMPT,
            tools=TOOLS,
            messages=messages,
        )

        if response.stop_reason != "tool_use":
            return "".join(
                block.text
                for block in response.content
                if block.type == "text"
            ).strip()

        messages.append({
            "role": "assistant",
            "content": response.content,
        })

        tool_results = []

        for block in response.content:
            if block.type != "tool_use":
                continue

            try:
                result = _execute_tool(
                    db,
                    block.name,
                    block.input,
                )
                content = _serialize_tool_result(result)

            except Exception as exc:
                content = json.dumps(
                    {"error": str(exc)},
                    ensure_ascii=False,
                )

            tool_results.append({
                "type": "tool_result",
                "tool_use_id": block.id,
                "content": content,
            })

        messages.append({
            "role": "user",
            "content": tool_results,
        })

    return (
        "ขออภัย ระบบวิเคราะห์ใช้เวลาประมวลผลเกินกำหนด "
        "กรุณาลองถามใหม่อีกครั้ง"
    )
