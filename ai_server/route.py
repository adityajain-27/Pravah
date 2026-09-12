"""
Top-level router — imports and mounts sub-application routers.
"""

import os
import sys

_AI_SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
if _AI_SERVER_DIR not in sys.path:
    sys.path.insert(0, _AI_SERVER_DIR)

from fastapi import APIRouter

router = APIRouter()

# Analysis engine: /analysis/...
try:
    from analysis_engine.route import router as analysis_router
except ImportError:
    try:
        from .analysis_engine.route import router as analysis_router
    except (ImportError, ValueError):
        analysis_router = None

if analysis_router:
    router.include_router(analysis_router, prefix="/analysis")

# Field report processing pipeline: /frp/...
try:
    from field_report_processor.route import router as frp_router
except ImportError:
    try:
        from .field_report_processor.route import router as frp_router
    except (ImportError, ValueError):
        frp_router = None

if frp_router:
    router.include_router(frp_router, prefix="/frp")
