from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import EnergyGeneration
from app.forecast_service import ForecastError, generate_forecast