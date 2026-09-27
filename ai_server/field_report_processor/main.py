"""
Standalone entry point for the field_report_processor sub-application.

Use this to run ONLY the FRP service (e.g. during development):
    uvicorn field_report_processor.main:app --reload

In production the top-level ai_server/main.py mounts this via route.py.

The decay sweep scheduled job lives in analysis_engine/scheduled_jobs/ and
is started separately by the analysis engine service — not by this process.
"""

from fastapi import FastAPI
from field_report_processor.route import router

app = FastAPI(
    title="NER-LIVE Evidence-to-Impact Spatial Intelligence Engine",
    version="2.0.0",
)
app.include_router(router)
