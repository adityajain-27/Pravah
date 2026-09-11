# NER Logistics Platform — Router Module (Module 2) Design

## What this module is

A truck-aware routing engine for India's North Eastern Region that optimizes
for **safety and reliability**, not just shortest distance or fastest time.
Standard routers (Google Maps, plain OSRM/GraphHopper defaults) treat a road
as either "exists" or "doesn't" and optimize purely on time/distance. This
module adds a third dimension — **susceptibility to disruption** — so a
route can knowingly prefer a slightly longer road over a shorter one that
crosses a landslide-prone slope, and can react within minutes when a real
disruption (landslide, flood, washout) makes a road temporarily unusable.

It's built on **OSRM** (Open Source Routing Machine) as the routing engine,
with a custom Lua profile for truck constraints, and a custom Python
pipeline layered on top for everything OSRM doesn't natively do: sourcing
risk data, injecting it into the graph, and updating it live.

---

## Core design principle: static vs dynamic risk

The single most important architectural decision in this module is
splitting "susceptibility" into two layers that are updated completely
differently, because they change at completely different timescales:

| Layer | What it captures | Update frequency | Where it lives |
|---|---|---|---|
| **Base terrain risk** | Slope, soil/geology, historical landslide density — physical properties of the terrain itself | Rare (only when your terrain dataset changes — maybe yearly) | Baked into the `.osm.pbf` as a tag, applied via `osrm-extract` + Lua |
| **Live/seasonal risk** | Monsoon intensity, rainfall accumulation, active confirmed disruptions | Continuous — daily, hourly, or event-triggered | Applied via `osrm-customize` segment-weight/speed files, never touches the PBF |

This split exists because OSRM's two preprocessing stages have very
different costs: `osrm-extract` (+ `osrm-partition`) rebuilds the whole
routing graph from scratch and is expensive; `osrm-customize` only
recomputes the parts of the graph touched by changed weights and finishes
in seconds to low minutes. Anything that changes often has to go through
the cheap path.

---

## Where the data comes from

**Road network (topology):**
- OpenStreetMap extract for the North Eastern Region, via Geofabrik
  (`.osm.pbf`). This is the base graph — nodes, ways, tags (highway class,
  oneway, maxweight/maxheight/maxlength/maxwidth, hgv access).

**Base terrain risk (static layer):**
- **Slope** — derived from a DEM (Digital Elevation Model). SRTM or ASTER
  GDEM, ~30m resolution, free, full NER coverage.
- **Historical landslide/flood inventory** — Geological Survey of India
  landslide susceptibility zonation; ISRO Bhuvan flood hazard atlases for
  NER states. Gives point/polygon locations of past events.
- **Soil/geology/land-use** — Bhuvan LULC (land-use/land-cover) layers and
  geological maps; deforested or loose-soil slopes score higher.
- These are combined into one `base_terrain_risk ∈ [0,1]` score per road
  segment via a spatial join (sample slope along the road buffer, distance
  to nearest historical event, geology class crossed → weighted formula).

**Live/seasonal risk (dynamic layer):**
- Rainfall/monsoon intensity data (IMD or similar meteorological feed) —
  drives a seasonal multiplier applied on top of base risk.
- **Field reports and disruption alerts** — this is where Module 1
  (traceability: multi-source gathering + source trust scoring + field
  report cross-checking) feeds directly into Module 2. A confirmed
  landslide/flood report from Module 1 becomes a disruption event here.
- Each disruption report arrives as a **coordinate** (and optionally a
  rough affected radius), not a way ID — it's an incident location, not a
  pre-existing dataset row.

**Truck vehicle constraints (static, but not risk-related):**
- Fixed physical parameters you set once — gross weight, height, width,
  length — matched against each road's `maxweight`/`maxheight`/`maxwidth`/
  `maxlength`/`hgv` OSM tags to hard-exclude roads the truck can't legally
  or physically use.

---

## The processing pipeline, stage by stage

### 1. Extraction (rare — only on topology or static-risk-model changes)

- `inject_static_risk.py` reads a precomputed `{way_id: risk_score}` table
  (output of the slope/soil/landslide spatial-join step) and writes a
  `base_terrain_risk` tag onto each matching OSM way in the `.osm.pbf`,
  using `pyosmium`.
- `osrm-extract` runs against this tagged PBF with `ner_truck_profile.lua`,
  which:
  - Excludes roads by `access`, `hgv=no`, or dimension tags the truck can't
    fit.
  - Assigns baseline `duration` from a truck-specific speed table (lower
    than car speeds, since trucks are more maneuverability-constrained on
    narrow/residential roads).
  - Inflates `weight` (not `duration`) by a mild multiplier from
    `base_terrain_risk` — so the router leans away from structurally risky
    terrain even before any live conditions are factored in, while
    displayed ETAs stay honest.
  - Is run with `--generate-edge-lookup`, producing a lookup table mapping
    each OSM way ID to the actual graph edge(s) it got split into (a way
    spanning an intersection becomes multiple graph edges).

### 2. Partitioning (rare — only alongside extraction)

- `osrm-partition` builds the Multi-Level Dijkstra cell hierarchy — chosen
  over the older Contraction Hierarchies algorithm specifically because
  MLD's customization step is cheap and incremental, which the live-update
  requirement (below) depends on.

### 3. Resolving segment identity (supporting both live paths below)

- `node_id_resolver.py` parses the edge-lookup output into a
  `way_id → [(from_node, to_node), ...]` index — needed because the
  segment-speed/weight file format OSRM reads at customize time is keyed by
  node pairs, not way IDs, and a single way can correspond to several graph
  edges.
- For **way-keyed** updates (static risk expansion, if ever recomputed
  without a full re-extract): `expand_way_scores()` copies a per-way score
  across every graph edge that way produced.
- For **point-keyed** updates (disruption reports): `DisruptionResolver`
  builds a spatial index (R-tree) over per-edge geometries — sliced from
  each way's ordered node coordinates — and snaps an incoming
  landslide/flood coordinate to the *specific* graph edge it falls on,
  optionally expanding to a buffer radius if the report implies a wider
  affected stretch. This keeps the update localized to the actual affected
  segment rather than penalizing the entire OSM way (which may cross an
  unaffected intersection).

### 4. Live weight computation and customize trigger (continuous / event-driven)

- `compute_seasonal_weights.py`: combines current rainfall/monsoon data
  with the road network to produce a seasonal multiplier per segment,
  layered on top of the OSRM-assigned baseline weight.
- Disruption events from Module 1 resolve via `DisruptionResolver` to
  specific edges and get written as near-zero speed (OSRM requires a small
  positive minimum, not literal zero) — making them technically traversable
  but effectively avoided unless there's no alternative.
- `trigger_customize.py` orchestrates: gather changed edges → write
  segment-speed-file / segment-weight-file CSV → run
  `osrm-customize --segment-speed-file updates.csv` (only recomputes cells
  containing changed edges) → hot-swap the running dataset via shared
  memory (`osrm-datastore`) so `osrm-routed` picks up the update with no
  downtime.

### 5. Serving

- `osrm-routed` runs the actual query engine (`route`, `table`, `match`,
  `trip`, `nearest` HTTP services) against the current dataset.
- A thin FastAPI wrapper (`api/`) sits in front of it: proxies requests to
  `osrm-routed`, and annotates responses with your own risk metadata
  (e.g., "this route crosses 2 medium-risk segments") for the frontend/
  authority dashboard to display, since OSRM's own response format has no
  concept of your risk scores.

---

## Why this shape, in one paragraph

Road *topology* is stable, so it lives in the expensive-to-rebuild layer
(extract/partition) and only gets touched when the map itself changes.
Truck constraints are physical and fixed, so they're static Lua logic.
Base terrain risk is geographically stable but not permanent, so it's
baked in at extraction but recomputed rarely. Everything that actually
varies day-to-day or event-to-event — monsoon intensity, confirmed
disruptions — is deliberately kept out of the OSM data entirely and routed
through OSRM's cheap, incremental `customize` mechanism, resolved down to
the specific graph edge (not the whole road) via geometry snapping, so a
single landslide never over-penalizes a road segment it didn't actually
affect.
