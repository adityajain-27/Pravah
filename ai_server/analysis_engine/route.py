"""Analysis engine routes — placeholder until the engine is implemented."""

from fastapi import APIRouter

router = APIRouter(tags=["analysis"])


@router.get("/health")
async def health():
    return {"status": "ok", "engine": "analysis"}
