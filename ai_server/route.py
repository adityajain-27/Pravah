"""
Top-level router — imports and mounts sub-application routers.

To add a new sub-application:
  1. Create a route.py inside its folder.
  2. Import its router here and include it with a prefix.
"""

from fastapi import APIRouter

from analysis_engine.route import router as analysis_router
from field_report_processor.route import router as frp_router

router = APIRouter()

# Field report processing pipeline
router.include_router(frp_router, prefix="/frp")

# Analysis engine (stub — routes defined in analysis_engine/route.py)
router.include_router(analysis_router, prefix="/analysis")
