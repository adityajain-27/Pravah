# Feature 2 — Complete Validation Guide

## AI/ML status

Feature 2 reuses Feature 1's intelligence engines internally (incident
handoff from Feature 1 -> Feature 2's digital twin). As of this update those
engines run on **real trained scikit-learn models by default** — see
`field_intelligence`'s `TESTING_GUIDE.md` / this repo's own
`data/models/*_meta.json` for details and reported accuracy.

The Digital Twin's **intervention optimizer stays intentionally rule-based**
(`recommendation_mode: RULE_BASED_OPTIMIZATION` in every response) — ranking
candidate interventions (reroute / clear road / deploy stock / escort) by a
transparent weighted-utility formula is the right tool for that job, not a
black-box model, and the code is honest about labeling it as such rather than
dressing up an optimizer as "AI-predicted."

## Fastest complete check

```bash
python scripts/feature2_test_all.py
```

This performs:
1. the full regression suite,
2. deployment/runtime API smoke checks,
3. ground-truth Digital Twin scenario evaluation.

## Real-world benchmark

Copy:

`data/evaluation/feature2_real_world_manifest.example.jsonl`

to your own manifest, replace the example event with verified incident coordinates/road/accessibility ground truth, then run:

```bash
python scripts/feature2_test_all.py data/evaluation/my_real_feature2_cases.jsonl
```

## Online/API testing

When the FastAPI app is running, open `/docs` and use:

- `GET /api/v1/digital-twin/testing/self-check`
- `POST /api/v1/digital-twin/testing/runtime-smoke`
- `POST /api/v1/digital-twin/testing/evaluate`

## What is validated

- Feature 1 incident-shaped payload -> Feature 2 handoff
- GPS/road matching and explicit UNMATCHED behavior
- accessibility and cascade output
- isolation counts
- resilience before/after
- intervention recommendation mode
- JSON-safe unreachable travel-time output
- no fabricated incident when `/impact/{incident_id}` is queried for an unknown ID

## Data integrity

`REAL_GIS_DATA_MODE` in this prototype means the curated NER GIS topology shipped with the project. Vehicle telemetry and inventories remain simulator/provider-driven until connected to live external systems. Do not describe simulated fleet/inventory data as live government data.
