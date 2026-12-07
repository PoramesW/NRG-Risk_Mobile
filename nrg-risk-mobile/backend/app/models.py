from datetime import datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class EnergyGeneration(Base):
    __tablename__ = "energy_generation"

    __table_args__ = (
        UniqueConstraint(
            "period",
            "fuel_type",
            name="uq_energy_generation_period_fuel",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    period: Mapped[Date] = mapped_column(Date, nullable=False, index=True)
    fuel_type: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    quantity_gwh: Mapped[float] = mapped_column(Float, nullable=False)


class GasImportShare(Base):
    __tablename__ = "gas_import_share"

    __table_args__ = (
        UniqueConstraint(
            "period",
            "source",
            name="uq_gas_import_share_period_source",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    period: Mapped[Date] = mapped_column(Date, nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    share_pct: Mapped[float] = mapped_column(Float, nullable=False)

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(50), nullable=False)
    username_lower: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="user")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
    )