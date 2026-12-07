
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.forecast_service import ForecastError, generate_forecast
from app.routers.auth import get_current_user


router = APIRouter(
    prefix="/forecast",
    tags=["Forecast"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/")
def get_forecast(db: Session = Depends(get_db)):
    try:
        return generate_forecast(db)

    except ForecastError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
