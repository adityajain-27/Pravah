# Build Plan: Router Module (OSRM-based)

## Objective

A truck-aware routing engine for the NER logistics platform that optimizes
for safety/reliability, not just distance or time — using OSRM with a
custom Lua profile for truck constraints and static terrain risk, plus a
live-update pipeline (Multi-Level Dijkstra `osrm-customize`) for seasonal
risk and real-time disruptions (landslide/flood) reported by Module 1.

**Prerequisite**: `data/derived/risk_scores.csv` from the static-risk
preprocessing module (see `plan_static_risk_preprocessing.md`) must exist
before step 1 below can run.

## Folder structure to build

```
router/
├── profiles/
│   └── ner_truck_profile.lua       # truck constraints + static risk weighting
│
├── data/
│   ├── raw/                        # ner.osm.pbf (gitignored, large)
│   └── processed/                  # .osrm.* files from extract/partition (gitignored)
│
├── pipeline/
│   ├── inject_static_risk.py       # writes base_terrain_risk tag into OSM PBF
│   ├── node_id_resolver.py         # way_id -> graph edge node-pairs; point-disruption -> edge
│   ├── compute_seasonal_weights.py # monsoon/rainfall multiplier -> segment-weight CSV
│   └── trigger_customize.py        # orchestrates: write CSV -> osrm-customize -> hot-swap
│
├── osrm/
│   ├── docker-compose.yml          # official osrm-backend image: extract/partition/customize/routed
│   └── scripts/
│       ├── extract.sh
│       ├── partition.sh
│       └── customize.sh
│
├── api/
│   ├── main.py                     # FastAPI app
│   └── routes/
│       ├── route.py                # /route — proxies OSRM route service + risk annotations
│       └── table.py                # /table — proxies OSRM table service
│
├── tests/
├── requirements.txt
└── README.md
```

## File-by-file build tasks

### `profiles/ner_truck_profile.lua`

- `setup()`: standard OSRM `api_version = 4` properties block, `weight_name = 'routability'`.
- Truck physical constants table: `weight`, `height`, `width`, `length` (tunable, defaults 16t / 3.8m / 2.5m / 12.0m).
- Speed table by `highway` tag, truck-appropriate (lower than car defaults on tertiary/residential/track — maneuverability, not just legal limit).
- `way_function`:
  - Exclude ways with no `highway` tag, `access=no|private`, or `hgv=no`.
  - Exclude ways where `maxweight`/`maxheight`/`maxwidth`/`maxlength` are below the truck's own dimensions.
  - Read `base_terrain_risk` tag (written by `inject_static_risk.py`); apply a **quadratic multiplier to `weight` only**, never to `duration` — displayed ETAs must stay honest even when the router avoids a segment.
- `turn_function`: fixed penalty for sharp turns and U-turns (start simple; refine against real NER routing behavior later).
- Run extraction with `--generate-edge-lookup` — required by `node_id_resolver.py` downstream.

### `pipeline/inject_static_risk.py`

- Input: base `.osm.pbf` + `risk_scores.csv` (`way_id,risk_score`) from the preprocessing module.
- Use `pyosmium.SimpleHandler`: for each way, if its ID is in the risk table, add a `base_terrain_risk` tag (formatted string, 3 decimal places); pass through unchanged ways/nodes/relations otherwise.
- Output: a new tagged `.osm.pbf`, ready for `osrm-extract`.
- Run once per static-risk-model update (rare — new terrain data or revised formula), not on a schedule.

### `pipeline/node_id_resolver.py`

Two responsibilities, kept in one file since they share the same underlying edge index:

1. **`NodeIdResolver`** — parses the `--generate-edge-lookup` output into a `way_id -> [(from_node, to_node), ...]` index. Provides `expand_way_scores({way_id: score}) -> {(from_node, to_node): score}` for any future way-keyed bulk update.
2. **`DisruptionResolver`** — builds a spatial index (R-tree via the `rtree` package) over per-edge geometries (sliced from each way's ordered node coordinates), and exposes `edge_for_point(lon, lat) -> (from_node, to_node)` to snap an incoming disruption report (a coordinate, not a way ID) to the specific graph edge it falls on — critical so a landslide doesn't over-penalize an entire way that only partially crosses the affected area.

### `pipeline/compute_seasonal_weights.py`

- Input: current rainfall/monsoon intensity data (source TBD — IMD feed or similar) joined against the road network.
- Output: a segment-weight/speed CSV (`from_node,to_node,speed` or `,weight`) applying a seasonal multiplier on top of the OSRM-assigned baseline — this is the layer that changes daily/hourly and must never touch the PBF or trigger re-extraction.
- Designed to run on a schedule (e.g. daily cron) or be triggered by an external rainfall-alert event.

### `pipeline/trigger_customize.py`

Orchestration only, no scoring logic of its own:

1. Gather changed edges (from `compute_seasonal_weights.py` output and/or `DisruptionResolver` resolutions of incoming Module 1 disruption reports).
2. Write the merged segment-speed-file / segment-weight-file CSV.
3. Run `osrm-customize --segment-speed-file updates.csv` (or `--segment-weight-file`) via subprocess or the Docker Compose service.
4. Hot-swap the updated dataset into the running `osrm-routed` process via shared memory (`osrm-datastore`) — no downtime gap.
5. For confirmed blockages (landslide/flood), write near-zero (not literal zero) speed for the specific resolved edge(s), optionally expanding to all edges intersecting a buffer around the report if a radius is provided.

### `osrm/docker-compose.yml` + `osrm/scripts/*.sh`

- Use the official `ghcr.io/project-osrm/osrm-backend` image — do not build OSRM from source.
- `extract.sh`: `osrm-extract -p /profiles/ner_truck_profile.lua --generate-edge-lookup /data/ner_tagged.osm.pbf`
- `partition.sh`: `osrm-partition /data/ner_tagged.osrm`
- `customize.sh`: `osrm-customize /data/ner_tagged.osrm` (plain) or with `--segment-speed-file` for updates — this is the script `trigger_customize.py` invokes.
- A long-running `osrm-routed --algorithm mld` service, exposed on the port the FastAPI wrapper calls.

### `api/main.py` + `api/routes/`

- FastAPI app, thin proxy layer in front of `osrm-routed`'s HTTP API.
- `routes/route.py`: calls OSRM's `/route/v1/driving/...`, merges in risk metadata per leg (e.g. "crosses N medium/high-risk segments") for the frontend/dashboard — OSRM's own response has no concept of your risk scores, so this annotation step has to live here.
- `routes/table.py`: proxies OSRM's `/table` service (many-to-many matrix) for VRP-style multi-stop optimization use cases elsewhere in the platform.

## Execution order (first full build)

```bash
# 0. Prerequisite: data/derived/risk_scores.csv from the preprocessing module

# 1. Tag the PBF with static risk
python pipeline/inject_static_risk.py data/raw/ner.osm.pbf data/raw/ner_tagged.osm.pbf ../preprocessing/data/derived/risk_scores.csv

# 2. Extract + partition (via docker-compose / osrm/scripts)
./osrm/scripts/extract.sh
./osrm/scripts/partition.sh
./osrm/scripts/customize.sh    # first customize, no updates yet — establishes baseline

# 3. Start the routing engine
docker-compose up -d osrm-routed

# 4. Start the API wrapper
uvicorn api.main:app --reload

# 5. (Ongoing, scheduled/event-driven) live updates
python pipeline/compute_seasonal_weights.py   # writes seasonal CSV
python pipeline/trigger_customize.py          # merges + re-customizes + hot-swaps
```

## Definition of done (first milestone)

- `/route` returns a truck-appropriate route between two NER points, respecting dimension/HGV exclusions.
- Route weight visibly avoids high-`base_terrain_risk` segments when an equivalent-time alternative exists (verify with a deliberately risky-vs-safe test pair of coordinates).
- `trigger_customize.py` run end-to-end at least once with a synthetic disruption coordinate, confirming the affected edge (and only that edge) shows near-zero speed post-customize, and that `osrm-routed` reflects the change after hot-swap without restart.
