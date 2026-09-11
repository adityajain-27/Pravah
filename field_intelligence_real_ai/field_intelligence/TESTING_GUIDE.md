# Feature 1 — Fast Testing Guide

## AI/ML status (read this first)

This project now ships **real, trained machine-learning models** by default
(`ENABLE_REAL_AI=true`, `NLP_PROVIDER=sklearn_ml`, `VISION_PROVIDER=sklearn_ml`):

| Component | Model | Trained via | Held-out accuracy |
|---|---|---|---|
| Text incident classifier | TF-IDF + Linear SVM | `training/train_text_classifier.py` | ~98% (see `data/models/text_classifier_meta.json`) |
| Vision incident classifier | OpenCV color/edge/texture features + RandomForest | `training/train_vision_classifier.py` | 100% on synthetic baseline (see `data/models/vision_classifier_meta.json`) |

**Why scikit-learn instead of a deep-learning model:** a PyTorch/ResNet setup
needs a 500MB+ wheel plus several GB of CUDA dependencies, and pretrained
ImageNet weights must be downloaded from a model hub — neither fits an
offline/restricted-network environment. The scikit-learn models above are
*genuinely trained* (the decision boundary is learned from labeled data, not
hand-written if/else rules) and fully reproducible offline. The original
PyTorch/ResNet18 pipeline (`training/train.py`) and the `spaCy`/`Transformers`
NLP providers are still in the codebase as an optional upgrade path for an
environment with GPU + model-hub access — see `requirements.txt`.

**Honest limitation:** the vision classifier is trained on a synthetic
baseline image set (solid-color images per class), so it separates those
perfectly but has not been validated on real field photos yet. To get a
production-grade vision model, drop real labeled photos into
`data/raw/<CLASS>/` and re-run `training/train_vision_classifier.py` — no
other code changes needed. Voice/STT remains a mock provider (Whisper needs a
model download not available in this environment).

Check what's active anytime via `GET /api/v1/testing/self-check` — it reports
real vs. mock/fallback status and won't claim AI is active when it isn't.

## Layer A — Automated system verification

Run everything already implemented in the repository:

```bash
python scripts/feature1_test_all.py
```

This checks the API, validation, NLP, voice fallback safety, vision safety,
video safety, geospatial logic, fusion, severity, accessibility, duplicate
handling, human verification, active learning, media upload, async lifecycle,
and the Feature 1 evaluation engine.

## Layer B — Real / imported data evaluation

1. Copy `data/test_samples/manifest.example.jsonl`.
2. Add one JSON object per real example.
3. Put the expected ground truth in `expected`.
4. Run:

```bash
python scripts/feature1_test_all.py path/to/my_real_manifest.jsonl
```

The system writes `evaluation_report.json` beside the manifest.

## Manifest format

```json
{
  "sample_id": "REAL-001",
  "report": {
    "report_id": "REAL-001",
    "latitude": 27.58,
    "longitude": 91.86,
    "text": "Your real field description",
    "photo_urls": ["/absolute/or/project/relative/path/image.jpg"],
    "video_urls": ["/absolute/or/project/relative/path/video.mp4"],
    "voice_url": "/absolute/or/project/relative/path/audio.wav",
    "metadata": {"source_dataset": "YOUR_DATASET", "evaluation": true}
  },
  "expected": {
    "incident_type": "LANDSLIDE",
    "accessibility_status": "COMPLETELY_BLOCKED",
    "minimum_confidence": 0.50,
    "expected_processing_success": true
  }
}
```

## Important integrity behavior

- File names are **not** used to infer incidents.
- A missing trained vision checkpoint returns `MODEL_UNAVAILABLE`; it does not
  run random neural-network weights.
- Missing/unreadable video does not fabricate synthetic incident predictions.
- Mock or fallback voice transcripts are excluded from incident fusion.
- Unavailable photo/video modalities do not consume fusion weight.
- The evaluation engine uses the expected labels you provide as ground truth.

## API testing endpoints

Start the application:

```bash
uvicorn app.main:app --reload
```

Then check:

- `GET /api/v1/testing/self-check`
- `POST /api/v1/testing/evaluate`

The evaluation endpoint accepts a JSON array of the same sample objects used in
the JSONL manifest.
