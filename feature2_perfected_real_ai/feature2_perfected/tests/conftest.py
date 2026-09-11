"""
Test Configuration — Database Isolation
========================================
Every test function gets a completely fresh, in-memory SQLite database.
This prevents:
  - UNIQUE constraint failures from stale dev data
  - Tests affecting each other
  - Tests polluting the development database

Usage:
    Use the `db` fixture for direct DB operations.
    Use `client` fixture for HTTP API calls — it automatically overrides get_db.
"""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi.testclient import TestClient

from app.main import app
from app.models.db_models import Base
from app.repositories.database import get_db


from sqlalchemy.pool import StaticPool

def make_test_engine():
    """Create a fresh in-memory SQLite engine."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    return engine


@pytest.fixture(scope="function")
def db():
    """
    Provides a clean database session for each test function.
    Rolls back all changes after the test completes.
    """
    engine = make_test_engine()
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()

    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture(scope="function")
def client(db):
    """
    Provides an HTTP test client with the test database injected.
    All API calls use an isolated in-memory SQLite database.
    """
    def override_get_db():
        try:
            yield db
        finally:
            pass  # session lifecycle managed by `db` fixture

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as c:
        yield c

    # Clean up override after test
    app.dependency_overrides.pop(get_db, None)


@pytest.fixture(scope="function")
def sample_report_payload():
    """Returns a minimal valid field report payload for testing."""
    from datetime import datetime, timezone
    return {
        "report_id": "REP-TEST-ISOLATED",
        "reporter_id": "OFFICER-TEST",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "latitude": 27.5872,
        "longitude": 91.8675,
        "gps_accuracy_meters": 10.0,
        "text": "Heavy rainfall caused mud and rocks to fall on the road. Vehicles are completely unable to pass.",
        "photo_urls": [],
        "video_urls": [],
        "voice_url": None,
        "selected_incident_type": "LANDSLIDE",
        "selected_severity": "HIGH",
        "accessibility_status": "COMPLETELY_BLOCKED",
        "metadata": {"source": "test", "data_source": "SIMULATED"},
    }


@pytest.fixture(scope="function")
def submitted_report(client, sample_report_payload):
    """Submits a sample report and returns the full pipeline result."""
    res = client.post("/api/v1/field-reports", json=sample_report_payload)
    assert res.status_code == 201, f"Report submission failed: {res.text}"
    return res.json()


@pytest.fixture(scope="function")
def submitted_incident(submitted_report):
    """Returns the incident created from the sample report."""
    return submitted_report["incident"]
