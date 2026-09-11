"""One-command verification for Feature 1.

Runs:
  1) environment / AI capability self-check
  2) complete automated pytest suite
  3) optional real-data evaluation manifest

Usage:
  python scripts/feature1_test_all.py
  python scripts/feature1_test_all.py data/test_samples/my_real_manifest.jsonl
"""
import json
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.testing.evaluation_engine import Feature1EvaluationEngine


def main() -> int:
    print("\n=== FEATURE 1 CAPABILITY & INTEGRITY CHECK ===")
    print(json.dumps(Feature1EvaluationEngine.self_check(), indent=2))

    print("\n=== AUTOMATED TEST SUITE ===")
    code = subprocess.call([sys.executable, "-m", "pytest", "tests", "-q"])
    if code != 0:
        return code

    if len(sys.argv) > 1:
        manifest = Path(sys.argv[1])
        print("\n=== REAL / IMPORTED DATA EVALUATION ===")
        code = subprocess.call([
            sys.executable,
            "scripts/run_feature1_evaluation.py",
            str(manifest),
        ])
        if code != 0:
            return code
    else:
        print("\nNo evaluation manifest supplied; automated code verification completed.")
        print("Next step: create a JSONL manifest using data/test_samples/manifest.example.jsonl.")

    print("\nFEATURE 1 VERIFICATION COMPLETED SUCCESSFULLY.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
