from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.repositories.database import get_db
from app.testing.evaluation_engine import (
    EvaluationReport,
    EvaluationSample,
    Feature1EvaluationEngine,
)

router = APIRouter(prefix="/testing", tags=["Feature 1 Testing"])


@router.get("/self-check")
def self_check():
    return Feature1EvaluationEngine.self_check()


@router.post("/evaluate", response_model=EvaluationReport)
def evaluate(samples: List[EvaluationSample], db: Session = Depends(get_db)):
    return Feature1EvaluationEngine.evaluate(db, samples)
