from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient

from app.main import app
from app.digital_twin.testing.evaluator import Feature2EvaluationEngine
from app.digital_twin.testing.models import Feature2TestCase


def load_jsonl(path: Path):
    cases = []
    for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            cases.append(Feature2TestCase.model_validate_json(line))
        except Exception as exc:
            raise RuntimeError(f"Invalid JSONL at line {line_no}: {exc}") from exc
    return cases


def main():
    manifest = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/evaluation/feature2_real_world_manifest.example.jsonl")
    print("=== FEATURE 2 COMPLETE TEST HARNESS ===")
    print(f"Manifest: {manifest}")

    print("\n[1/3] Running automated regression tests...")
    rc = subprocess.call([sys.executable, "-m", "pytest", "tests", "-q"])
    if rc != 0:
        raise SystemExit(rc)

    print("\n[2/3] Running deployment/runtime API smoke tests...")
    client = TestClient(app)
    for method, path, payload in [
        ("GET", "/health", None),
        ("GET", "/api/v1/digital-twin/testing/self-check", None),
        ("POST", "/api/v1/digital-twin/testing/runtime-smoke", {}),
        ("GET", "/api/v1/digital-twin/state", None),
        ("GET", "/api/v1/digital-twin/resilience", None),
    ]:
        response = client.request(method, path, json=payload)
        print(f"  {method} {path}: {response.status_code}")
        if response.status_code >= 400:
            print(response.text)
            raise SystemExit(2)

    print("\n[3/3] Running ground-truth scenario evaluation...")
    cases = load_jsonl(manifest)
    summary = Feature2EvaluationEngine().evaluate(cases)
    print(json.dumps(summary.model_dump(mode="json"), indent=2))

    print("\n=== FINAL ===")
    print(f"Regression tests: PASS")
    print(f"Runtime API smoke: PASS")
    print(f"Scenario pass rate: {summary.pass_rate * 100:.2f}% ({summary.passed_samples}/{summary.total_samples})")


if __name__ == "__main__":
    main()
