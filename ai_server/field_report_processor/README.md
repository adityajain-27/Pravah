# NER-LIVE Evidence-to-Impact Spatial Intelligence Engine

A runnable FastAPI pipeline that turns uncertain field evidence into corroborated incident intelligence, a Shapely-generated impact geometry, road-segment impact scores, and map-ready GeoJSON. Version 1.1 adds an offline provider chain for location and vision intelligence, explicit explainable multimodal fusion, and Haversine DBSCAN clustering.

## Run

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000/docs`, submit `POST /reports`, then retrieve the result through the report endpoints. The included road dataset is deliberately small, replace `data/roads.geojson` with a production network.

Scoring is explainable: road impact is `0.50 spatial + 0.20 severity + 0.15 evidence confidence + 0.10 agreement + 0.05 freshness`. Freshness follows a configurable 12-hour exponential half-life. Impact radii are centralized in `app/config.py` and use incident type, GPS uncertainty, corroboration and conflicts.

Validation confidence is a separate `0–1` score returned in
`multimodal_understanding.validation`. It adds the weighted evidence actually
available for a report: valid payload (0.20), text quality (up to 0.20),
image evidence quality (up to 0.20), validated submitted/EXIF location (0.15),
text-image consistency (up to 0.15), and incident-classification confidence
(up to 0.10). A supplied image that yields no incident-specific evidence does
not count as confirmation; contradictory text and image evidence receives a
0.20 consistency signal. The complete contribution breakdown is saved in the
existing disruption `confidence_breakdown` JSON.

The bundled road GeoJSON follows the production hand-off contract: `segment_id`, `road_name`, `road_type`, and `district` properties plus a LineString geometry. Runtime report state is kept in memory; restarting the service clears submitted reports and segment state.

## Mobile-client and schema integration

`POST /reports` accepts both the original fields and the field-client shape:

```json
{
  "report_id": "REP-100",
  "image_url": "https://trusted-service.example/report.jpg",
  "text": "Flood blocking NH-13 near Bomdila",
  "location": {"lat": 27.584, "lon": 91.867},
  "timestamp": "2026-09-11T10:30:00Z",
  "metadata": {"reporter_role": "TRUSTED_OFFICER"}
}
```

Remote image URLs are recorded but deliberately not fetched by the API. The authenticated field-ingestion service must download them to `image_path` before local EXIF and vision processing. This prevents the analysis API from becoming an unrestricted URL fetcher.

Road input requires `properties.segment_id`; the engine preserves this canonical identifier and updates the latest in-memory `segment_state` after each analysis. For the supplied North East India data, all metric buffering and distance calculations use UTM 46N (`EPSG:32646`) before results are converted back to WGS84 GeoJSON.

Trusted-officer reports get a 0.98 geographic-source reliability factor; they are never treated as absolute certainty, so EXIF/submitted-GPS conflicts remain visible. Cold-start incidents apply a 500 m minimum zone (1,000 m for floods), configurable in `app/config.py`.

## Optional Qwen2.5-VL image understanding

The core pipeline works without a VLM. To enable genuine local image captioning and hazard interpretation, install the optional runtime and start the API with a local-compatible PyTorch environment:

```powershell
pip install -r requirements-vision.txt
```

By default the engine loads `Qwen/Qwen2.5-VL-3B-Instruct` on its first image request. Set `QWEN_VL_MODEL_ID` to another compatible Qwen2.5-VL model if needed. Model weights are intentionally not included in this project ZIP because they are several gigabytes; Hugging Face downloads them into its local cache during first use. If the optional dependencies or model are unavailable, the API automatically uses its classical CV fallback and reports that provider in every response.
