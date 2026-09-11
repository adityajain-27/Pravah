"""CLI: evaluate a JSONL manifest through the complete Feature 1 pipeline.

Usage:
  python scripts/run_feature1_evaluation.py data/test_samples/manifest.example.jsonl
"""
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.db_models import Base
from app.testing.evaluation_engine import Feature1EvaluationEngine


def main():
    if len(sys.argv) < 2:
        print("Usage: python scripts/run_feature1_evaluation.py <manifest.jsonl> [output.json]")
        raise SystemExit(2)

    manifest = Path(sys.argv[1])
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else manifest.with_name("evaluation_report.json")

    # Real-data evaluation uses an isolated in-memory database so the test run
    # cannot pollute or depend on the user's development database.
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    samples = Feature1EvaluationEngine.load_manifest(manifest)
    db = Session()
    try:
        report = Feature1EvaluationEngine.evaluate(db, samples)
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()

    output.write_text(json.dumps(report.model_dump(mode="json"), indent=2), encoding="utf-8")
    print(json.dumps(report.summary.model_dump(), indent=2))
    print(f"Full evaluation report written to: {output}")


if __name__ == "__main__":
    main()
