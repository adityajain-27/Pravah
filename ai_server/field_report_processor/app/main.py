from fastapi import FastAPI
from app.api.reports import router as reports
from app.api.health import router as health

app = FastAPI(
    title='NER-LIVE Evidence-to-Impact Spatial Intelligence Engine',
    version='1.0.0'
)
app.include_router(health)
app.include_router(reports)
