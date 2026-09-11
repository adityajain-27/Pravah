import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse

from app.config import settings
from app.repositories.database import init_db
from app.api import reports, incidents, alerts, scenarios, media, digital_twin_routes, digital_twin_testing

# Initialize DB tables
init_db()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="AI-Powered Field Report, Disruption and Alert Intelligence System for SIH Problem Statement SIH26002."
)

# CORS middleware for mobile/web app integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers
app.include_router(reports.router, prefix=settings.API_V1_STR)
app.include_router(incidents.router, prefix=settings.API_V1_STR)
app.include_router(alerts.router, prefix=settings.API_V1_STR)
app.include_router(scenarios.router, prefix=settings.API_V1_STR)
app.include_router(media.router, prefix=settings.API_V1_STR)
app.include_router(digital_twin_routes.router, prefix=settings.API_V1_STR)
app.include_router(digital_twin_testing.router, prefix=settings.API_V1_STR)

# Mount Static Files for Dashboard UI
static_dir = os.path.join(os.path.dirname(__file__), "static")
os.makedirs(static_dir, exist_ok=True)
app.mount("/app", StaticFiles(directory=static_dir, html=True), name="static")

@app.get("/")
def root_redirect():
    return RedirectResponse(url="/app/index.html")

@app.get("/health")
def health_check():
    return {"status": "HEALTHY", "system": settings.PROJECT_NAME, "version": settings.VERSION}
