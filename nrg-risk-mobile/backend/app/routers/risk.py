
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.risk_service import RiskError, risk_analysis
from app.forecast_service import ForecastError
from app.routers.auth import get_current_user


router = APIRouter(
    prefix="/risk",
    tags=["Risk Analysis"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/analysis")
def get_risk_analysis(
    period: str,
    db: Session = Depends(get_db),
):
    try:
        return risk_analysis(db, period)

    except RiskError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    except ForecastError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
