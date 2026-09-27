# PRAVAAH AI & Spatial Intelligence Server (`ai_server`)

> **Port:** `8001`  
> **Framework:** FastAPI / Uvicorn  
> **Entrypoint:** `main:app` (`uvicorn main:app --host 0.0.0.0 --port 8001`)

The **PRAVAAH AI Server** is the dedicated analytical and spatial intelligence backend for the PRAVAAH platform. It runs side-by-side with the Express.js Node server (`port 8000`) and the OSRM custom graph router.

It unites two core engines:
1. **Field Report Processor (FRP)**: Multimodal hazard ingestion, geocoded corridor slicing (Type A), PostGIS gazetteer verification, dynamic Bayesian reporter trust $R(u)$, peer voting credibility $Cr$, and balanced speed degradation ($\alpha$).
2. **Analysis Engine**: Continuous temporal disruption recovery decay, regional district connectivity matrix scoring across 125 North-Eastern districts, and live XGBoost flood risk inference.

---

## 1. Unified Background Master Scheduler

The AI Server orchestrates background tasks via a single **`AsyncIOScheduler`** mounted on the FastAPI `lifespan` in [`ai_server/main.py`](main.py). 

Synchronous analysis routines (`dist_connectivity`, `flood_prediction_pipeline`) are dispatched using `asyncio.to_thread` to ensure that FastAPI's non-blocking async event loop remains fully responsive to inbound HTTP traffic.

| Task Name | Module | Interval | Description |
|---|---|---|---|
| **Disruption Decay Sweep** | [`analysis_engine/decay_runner.py`](analysis_engine/decay_runner.py) | **Every 15 min** | Evaluates active disruptions against their inception timestamp (`started_at`). Applies exponential decay $\alpha(t) = 1 - (1 - \alpha_0)e^{-\lambda t}$. Closes and restores road segments to base speed when $\alpha \ge 0.99$ or clearance time elapsed. |
| **District Connectivity Matrix** | [`analysis_engine/dist_connectivity.py`](analysis_engine/dist_connectivity.py) | **Every 30 min** | Evaluates both external accessibility (Task 1: travel time from Guwahati hub vs baseline OSRM graph) and internal road network health (Task 2: blockage ratios and speed degradation) across all 125 NER districts. |
| **Flood Risk Prediction** | [`analysis_engine/flood_prediction_pipeline.py`](analysis_engine/flood_prediction_pipeline.py) | **Every 60 min** | Pulls 3h/6h/24h/72h IMD precipitation observations, evaluates the trained XGBoost model, and writes 24h risk scores into `segment_state.predicted_risk_24h` and `risk_scores`. |

---

## 2. API Routes Directory

The AI Server mounts all endpoints under two distinct prefixes:
- `/frp/*`: Field Report Processor & peer voting routes.
- `/analysis/*`: Analysis Engine pipelines and manual triggers.

### 2.1 Field Report Processor (`/frp`)

| Method | Path | Description | Key Parameters / Request Body |
|---|---|---|---|
| `GET` | `/frp/health` | Health check for FRP service. | None |
| `POST` | `/frp/reports` | Ingest and process a multimodal field report. Runs full 10-step pipeline (corridor resolution, multimodal quality, spatial evidence, GIS propagation, and DB persistence). | Body: `{ "report_id": str, "text": str, "image_url"?: str, "latitude"?: float, "longitude"?: float, "gps_accuracy_meters"?: float, "metadata"?: dict }` |
| `POST` | `/frp/reports/{report_id}/votes` | Submit a peer confirmation upvote (`+1`) or downvote (`-1`). Updates report credibility accumulator $Cr = \tanh(\text{Acc})$ weighted by voter reputation $R(v)$. | Body: `{ "voter_id": UUID, "vote": 1 \| -1, "comment"?: str }` |
| `GET` | `/frp/reports/{report_id}/votes` | Get real-time vote breakdown (upvotes, downvotes, current credibility score $Cr$, and evidentiary weight $W$). | Path: `report_id` (UUID) |

---

### 2.2 Analysis Engine (`/analysis`)

| Method | Path | Description | Key Parameters / Request Body |
|---|---|---|---|
| `GET` | `/analysis/health` | Health check for Analysis Engine service. | None |
| `POST` | `/analysis/decay/run` | **Manual Decay Sweep Trigger**: Manually execute a sweep across all active disruptions without waiting for the 15-minute interval. | None |
| `POST` | `/analysis/flood-prediction` | **Trigger Flood Risk Pipeline**: Execute XGBoost flood risk inference on road segments. | Body: `{ "dry_run": false, "predict_live": true, "route"?: str, "model_path"?: str }` |
| `POST` | `/analysis/district-connectivity`| **Trigger District Connectivity Job**: Calculate external and internal connectivity scores for NER districts. | Body: `{ "district_ids"?: [int] }` (omitting scores all 125 districts) |

---

## 3. Directory & File Organization

```
ai_server/
├── main.py                     # Master FastAPI application, CORS & Master Lifespan Scheduler
├── route.py                    # Top-level gateway router mounting /frp and /analysis
├── DockerFile                  # Production Python 3.12 Dockerfile
├── requirements.txt            # Unified dependencies (FastAPI, APScheduler, XGBoost, etc.)
├── README.md                   # This master documentation
│
├── analysis_engine/            # Scheduled & macro analytical modeling
│   ├── decay_runner.py         # Single combined disruption decay sweep & scheduler logic
│   ├── dist_connectivity.py    # 125 NER district connectivity scoring against OSRM
│   ├── flood_prediction_pipeline.py # IMD weather loading & XGBoost road flood inference
│   ├── route.py                # Analysis router (/analysis/decay/run, /flood-prediction, etc.)
│   └── main.py                 # Standalone development entrypoint for analysis engine
│
└── field_report_processor/     # Micro-level multimodal hazard processing
    ├── README.md               # Detailed technical & mathematical specification for FRP
    ├── route.py                # FRP router (/frp/reports, /frp/reports/{id}/votes)
    ├── requirements.txt        # FRP sub-dependencies
    └── app/
        ├── config.py           # Radii, bounding boxes & decay constants
        ├── db.py               # Async SQLAlchemy queries & PostGIS raw SQL operations
        ├── pipeline.py         # 10-step orchestrator from input to road speed degradation
        ├── multimodal.py       # Pattern-based corridor extraction, Qwen-VL & quality scoring
        ├── spatial_evidence.py # 25 km historical retrieval, directional agreement & DBSCAN
        ├── impact_zone.py      # Dual-resolution (Type A linear corridor & Type B buffering)
        ├── segment_scoring.py  # Segment scoring, impact classification & propagation
        ├── disruption_merging.py # Multi-report spatial matching, deduplication & geometry union
        ├── trust/
        │   ├── reporter_trust.py    # Dynamic Bayesian reputation R(u) & geofencing
        │   └── confidence_assembly.py # Unified confidence assembly C
        ├── speed_alpha/
        │   ├── disruption_severity.py # Hazard severity table D_s & closure floors
        │   └── decay.py        # Half-life tau and hard clearance calculations
        └── votes/
            └── processor.py    # Peer voting, voting window validation & tanh accumulator
```

---

## 4. Environment Variables (`.env`)

Configure `.env` in the root of `ai_server/`:

```ini
# PostgreSQL with PostGIS extension (AsyncPG driver)
DATABASE_URL=postgresql+asyncpg://postgres:password@localhost:5432/pravah

# Service Port
PORT=8001

# OSRM Router Backend (for dist_connectivity)
OSRM_URL=http://localhost:5000

# Optional Local Vision-Language Model
QWEN_VL_MODEL_ID=Qwen/Qwen2.5-VL-3B-Instruct
```

---

## 5. Running the AI Server

### Local Development:
```powershell
# From Pravah/ai_server:
uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

### Production via Docker:
```bash
docker build -t pravah-ai-server -f DockerFile .
docker run -d --name pravah-ai-server --network host --env-file .env pravah-ai-server
```
