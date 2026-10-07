# PRAVAH Routing Engine (`router/`)

> **System Documentation Map**
> - **[`data_analysis/DESIGN_PHILOSOPHY.md`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/DESIGN_PHILOSOPHY.md)** — Full design thinking log, why we decoupled `rate` and `speed`, PBF data audit, and the 12-step plan of action.
> - **[`data_analysis/README.md`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/README.md)** — Inside-out guide to the offline geospatial feature engineering pipeline (`step0` through `step11`).
> - **[`router/README.md`](file:///c:/Projects/PRAVAAH/Pravah/router/README.md) *(this document)*** — Routing philosophy (`a = f(x, y, z)`), OSRM fundamentals & internals, historical misconceptions, day-1 deployment, and the implemented router codebase.

---

## Table of Contents

1. [Our Routing Philosophy & Functional Model (`a = f(x, y, z)`)](#1-our-routing-philosophy--functional-model-a--fx-y-z)
2. [OSRM Fundamentals, Internals & How We Customize It](#2-osrm-fundamentals-internals--how-we-customize-it)
3. [Historical Misconceptions About OSRM & How They Shaped Our Design](#3-historical-misconceptions-about-osrm--how-they-shaped-our-design)
4. [Current Router Implementation, Boundary with `data_analysis/`, & Day-1 Deployment](#4-current-router-implementation-boundary-with-data_analysis--day-1-deployment)

---

## 1. Our Routing Philosophy & Functional Model (`a = f(x, y, z)`)

### 1.1 The Four Goals of Our Router
When routing a **16-tonne logistics truck** (`height = 3.8m`, `width = 2.5m`, `length = 12.0m`) across North-East India, our router is designed around four goals:

1. **Safer Paths (`disaster_proneness`):**
   - Even when the weather is currently clear, some mountain highways sit under unstable debris chutes and some valley roads sit in low-lying river floodplains. Our routes proactively prefer roads with lower structural hazard (`disaster_proneness`) when a reasonable alternative exists.
2. **Flexible / Escapable Paths (`ease_of_rerouting`):**
   - In North-East India, a road might run for 20 km along a gorge with zero truck-drivable side-roads. If a landslide occurs ahead, a truck on that corridor is completely trapped. We score every segment by its **topological flexibility (`ease_of_rerouting`)** — how many other truck-capable segments connect to its endpoints and how far a truck must travel to reach a branching junction where it can turn around or divert — and prefer corridors with easier escape options.
3. **Strict Truck Physical & Legal Constraints (`ner_truck_profile.lua` + `base_speed`):**
   - Footpaths, narrow service alleys/driveways, `hgv=no` roads, bridges with `maxweight < 16t`, and tunnels with `maxheight < 3.8m` are hard-excluded from the routing graph in Lua.
   - For all drivable truck roads, baseline speed (`base_speed`) reflects how fast a loaded 16-tonne truck actually moves across that segment's highway class, pavement surface, hill slope, and hairpin curvature.
4. **Honest ETAs: Separating Path Avoidance (`rate`) from Travel Time (`speed`):**
   - Previously, trying to make the router avoid a risky or disrupted road meant artificially lowering its `speed` (e.g., to `1.0 km/h`). Whenever a truck was forced to use that road anyway, the reported ETA exploded (adding 5–30 fake hours).
   - OSRM maintains two separate variables per segment of length $L$:
     - **`duration` (ETA in seconds):** Driven by **`speed`** ($\text{duration} = \frac{L}{\text{speed} / 3.6}$).
     - **`weight` (Path selection cost minimized by Dijkstra):** Driven by **`rate`** ($\text{weight} = \frac{L}{\text{rate}}$). Because `rate` is in the denominator, **lowering `rate` increases `weight`**, making OSRM avoid the segment without altering `duration`!

---

### 1.2 Probable vs. Observed Disruptions: What Impacts Only `rate` vs. What Impacts `speed`

Separating `rate` (how strongly OSRM avoids a segment) from `speed` (how fast the truck physically moves if it drives on that segment) allows us to handle **probable (predicted)** and **observed** disruptions cleanly:

| Factor / Scenario | Impacts `rate` (Path Avoidance)? | Impacts `speed` (Travel Time / ETA)? | Why? |
| :--- | :---: | :---: | :--- |
| **Static Hazard (`disaster_proneness`) & Low Escape Flexibility (`ease_of_rerouting`)** | **Yes** (lowers `base_rate`) | **No** | When the road is open, a truck drives at its normal physical `base_speed` (honest ETA), while a lower `base_rate` nudges OSRM toward safer, more flexible corridors. |
| **Probable / Predicted Disruption** *(e.g., heavy rainfall warning or 24h ML flood/landslide prediction)* | **Yes** (lowers `current_rate` via `disruption_driven_penalty_score`) | **No** (`current_speed = base_speed`) | A predicted disruption has not physically blocked the road yet. Lowering `current_rate` makes OSRM detour around the probable hazard zone if an alternative exists, but if the truck must take that road right now, its ETA remains honest. |
| **Observed Disruption** *(actual flood, landslide, or blockage reported on the road)* | **Yes** (drops `current_rate` sharply, down to `0.01` if impassable) | **Yes** (lowers `current_speed` based on **disaster type & physical slowdown**) | Once a disruption is physically present, `current_rate` drops so OSRM detours around it, AND `current_speed` drops according to how much that specific **disaster type** physically slows a truck down. Even on an impassable blockage, near-zero `rate` (`0.01`) is what forces the detour — we no longer need a fake `1.0 km/h` speed hack that corrupts ETAs. |

---

### 1.3 Functional Dependency Model (`a = f(x, y, z)`)

The entire `data_analysis/` pipeline exists to compute the inputs to `base_speed` and `base_rate`. Written in functional notation `a = f(x, y, z)`, here is how every variable in the system connects:

```text
1. OSRM Segment Cost & ETA:
   weight   = f(length_m, current_rate)
   duration = f(length_m, current_speed)

2. Live Runtime Speed & Rate:
   current_speed = f(base_speed, observed_disaster_type, observed_severity)
   current_rate  = f(base_rate, disruption_driven_penalty_score)
   disruption_driven_penalty_score = f(is_observed_vs_predicted, probability_or_severity)

3. Offline Baseline Speed & Rate (computed in data_analysis/):
   base_speed = f(highway, surface, maxspeed, lanes, avg_slope, curvature_deg_per_km)
   base_rate  = f(base_speed, disaster_proneness, ease_of_rerouting, highway_class_penalty)

4. Escape Flexibility Score:
   ease_of_rerouting = f(shared_node_segments_count, dist_to_uturn_m, is_bridge, is_tunnel)
   # Note: shared_node_segments_count and dist_to_uturn_m are computed on the truck-passable
   # graph (excluding 'track' and 'service' ways so dirt tracks aren't counted as highway escapes)

5. Structural Hazard Score:
   disaster_proneness = f(landslide_risk, flood_risk)

6. Landslide & Flood Static Risk (Factor 1 Critical Threshold -> Factor 2 Annual Frequency):
   landslide_risk = f(
       gsi_susceptibility,         # 100m IIT-D ILSM landslide probability raster
       dist_to_high_ls_m,          # Distance to nearest high-susceptibility runout zone
       high_risk_chunk_count,      # Count of <=100m sub-chunks with steep slope & high ILSM
       max_slope_buffer_deg,       # Max hillside slope within 150m of road (90m MERIT DEM)
       p90_slope_buffer_deg,       # 90th-percentile buffered slope along segment
       cross_slope_deg,            # Terrain slope perpendicular to road bearing
       min_plan_curvature,         # Concave gully / debris-chute curvature
       monsoon_aspect_score,       # Orientation toward SSW monsoon moisture winds
       is_tunnel                   # Tunnel immunity gate
   )

   flood_risk = f(
       hand_proxy_m,               # Height Above Nearest Drainage channel (DEM + OSM waterways)
       dist_to_water_m,            # Distance to nearest OSM river/stream/waterbody
       tpi_500m_min,               # Local depression depth within 500m radius
       tpi_2km_min,                # Valley-scale lowness within 2km radius
       twi_proxy,                  # Topographic Wetness Index (upslope catchment accumulation)
       avg_slope,                  # Road grade (water drains off steep roads, pools on flat ones)
       glofas_rp10..500_depth_m,   # 90m Copernicus JRC GloFAS return-period flood water depths
       highway,                    # Road embankment elevation proxy
       is_bridge                   # Bridge deck clearance immunity gate
   )
```

*(For the exact mathematical formulas and raster processing steps behind each function above, see **[`../data_analysis/README.md`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/README.md)**).*

---

## 2. OSRM Fundamentals, Internals & How We Customize It

### 2.1 The Three Graph Representations Inside OSRM
To understand how OSRM routes trucks and why `--segment-speed-file` works the way it does, you need to know the three graphs OSRM constructs internally:

1. **OpenStreetMap Ways (Raw Input `.osm.pbf`):**
   - In OSM, a `way` (`way_id`) is a polyline drawn by a mapper that can span many kilometres across dozens of intersections (`285,323` truck-drivable ways in NER).
   - You cannot route directly on whole OSM ways because trucks turn from one road onto another at **intersections** in the middle of ways.
2. **The Node-Based Graph (NBG — Physical Road Segments):**
   - During extraction, OSRM splits OSM ways at every node shared by $\ge 2$ ways (an intersection) and at barrier nodes.
   - Each intersection-to-intersection piece is a **physical road segment** (`585,821` segments in NER), made up of consecutive GPS vertex pairs $(n_1, n_2), (n_2, n_3), \dots, (n_{k-1}, n_k)$ along its polyline (`7,079,017` vertex-to-vertex NBG sub-segments total).
   - **Why OSRM cannot stop at the NBG:** In the NBG, vertices are intersections and edges are road segments. When Dijkstra reaches intersection $X$, it does not know *which road segment was used to enter $X$*, so it cannot compute turn angles, apply turn penalties (`+15s` for a $90^\circ$ turn, `+60s` for a U-turn), or enforce turn restrictions.
3. **The Edge-Based Graph (EBG — `.osrm.ebg`):**
   - To model turns at intersections, OSRM inverts the graph into the **Edge-Based Graph (EBG)**:
     - Every **directed road segment** becomes an **EBG Node** (`1,064,064` EBG nodes in NER).
     - Every **allowed turn maneuver** from Segment $A$ into Segment $B$ at an intersection becomes an **EBG Edge** (`2,033,002` EBG edges in NER).
   - **Where `duration` and `weight` live:** Because each directed road segment is an **EBG Node**, a segment's traversal `duration` and routing `weight` are stored on the EBG structures (`.osrm.ebg` and `.osrm.enw`).

```mermaid
flowchart TD
    WAY["1. Raw OSM Way (285,323 ways)<br/>A single polyline spanning multiple intersections<br/>n1 ─── n2 ─── [Intersection n3] ─── n4 ─── n5"]
    NBG["2. Node-Based Graph / NBG (585,821 physical segments)<br/>Split at Intersection n3 into Segment A and Segment B:<br/>Segment A: (n1 → n2 → n3)  |  Segment B: (n3 → n4 → n5)"]
    EBG["3. Edge-Based Graph / EBG (.osrm.ebg)<br/>• Segment A becomes EBG Node [A] (holds Segment A's duration & weight)<br/>• Segment B becomes EBG Node [B] (holds Segment B's duration & weight)<br/>• The turn at n3 from A to B becomes EBG Edge [A ──(turn penalty)──> B]"]

    WAY --> NBG --> EBG
```

---

### 2.2 The Four OSRM MLD CLI Stages
OSRM offers two routing algorithms: **CH** (Contraction Hierarchies, where updating weights requires minutes of re-contraction) and **MLD** (Multi-Level Dijkstra, where weights can be re-customized in seconds). PRAVAH uses **MLD**, which consists of four CLI stages:

| Stage | Binary | When It Runs | What It Does |
| :--- | :--- | :--- | :--- |
| **1. Extract** | `osrm-extract` | **Once** (on initial deploy) | Runs [`ner_truck_profile.lua`](file:///c:/Projects/PRAVAAH/Pravah/router/profiles/ner_truck_profile.lua) on `ner_tagged.osm.pbf` to filter out non-truck ways, splits ways at intersections into the NBG, expands the NBG into the EBG (`.osrm.ebg`), and builds the spatial R-tree index (`.osrm.ramIndex`). |
| **2. Partition** | `osrm-partition` | **Once** (after `osrm-extract`) | Partitions the EBG into a 4-level hierarchy of MLD cells (`5,255` $\to$ `397` $\to$ `27` $\to$ `1` cells) and writes `.osrm.partition` and `.osrm.cells`. |
| **3. Customize** | `osrm-customize` | **Initial deploy + Every live disruption update** | Reads `--segment-speed-file` (`from_node,to_node,speed,rate`), mutates segment `duration` and `weight` in `.osrm.ebg` / `.osrm.enw` **in-place**, and recomputes MLD cell boundary shortcuts (`.osrm.cell_metrics`, `.osrm.mldgr`). |
| **4. Datastore** | `osrm-datastore` | **After every `osrm-customize`** | Loads the updated graph into POSIX shared memory (`/dev/shm/osrm-0`) and atomically swaps the active pointer so `osrm-routed` serves the new weights with zero downtime. |

---

### 2.3 What [`ner_truck_profile.lua`](file:///c:/Projects/PRAVAAH/Pravah/router/profiles/ner_truck_profile.lua) Includes: V1 vs. V2 & Why It Is Minimal Now

During `osrm-extract`, OSRM calls `process_way(profile, way, result, relations)` in [`profiles/ner_truck_profile.lua`](file:///c:/Projects/PRAVAAH/Pravah/router/profiles/ner_truck_profile.lua) **once per OSM way (`285,323` ways) — before ways are split into the `585,821` segments**.
- Because segments do not exist yet when `process_way()` runs, Lua **cannot** assign segment-level speeds or rates.
- However, if `process_way()` does not set `result.forward_mode` and a positive `result.forward_speed`, OSRM permanently discards that way from the graph.

This realization drove our transition from **V1** to **V2** of `ner_truck_profile.lua`:

| Aspect | Legacy V1 Lua Profile | Current V2 Minimal Lua Profile ([`ner_truck_profile.lua`](file:///c:/Projects/PRAVAAH/Pravah/router/profiles/ner_truck_profile.lua)) |
| :--- | :--- | :--- |
| **Speed & Risk Granularity** | Computed coarse **way-level** speeds (`HIGHWAY_SPEED` + binary unpaved factor) and read a synthetic way-level `risk_score` tag injected into the `.osm.pbf` by `inject_static_risk.py`. | **Minimal placeholder (`20 km/h`) in Lua.** Exact **segment-level** `(base_speed, base_rate)` are injected right after partitioning via `osrm-customize --segment-speed-file`. |
| **Terrain Slope & Curvature** | Ignored DEM slope and horizontal curvature inside Lua. | Handled per segment in `data_analysis/` (`avg_slope` + `curvature_deg_per_km`) and baked in via `osrm-customize`. |
| **Changing Speed/Rate Formulas** | Required rewriting the `.osm.pbf`, re-running `osrm-extract`, and re-running `osrm-partition`. | Only requires `osrm-customize` — zero PBF modification, zero re-extraction! |

**What V2 [`ner_truck_profile.lua`](file:///c:/Projects/PRAVAAH/Pravah/router/profiles/ner_truck_profile.lua) is responsible for today:**
1. **Hard Highway & Service Subtype Filter:** Keeps only the 14 truck-drivable highway classes (`motorway`, `trunk`, `primary`, `secondary`, `tertiary`, `unclassified`, `residential`, `road`, `service`, `track`, and `*_link`), and rejects narrow `service` subtypes (`parking_aisle`, `driveway`, `alley`, `emergency_access`).
2. **Legal Access & HGV Filter:** Rejects `access=no/private/customers`, `motor_vehicle=no/private`, `vehicle=no/private`, `hgv=no/prohibited`, and `goods=no/private`.
3. **16-Tonne Truck Dimension Filter:** Rejects ways tagged with `maxweight < 16.0` t, `maxheight < 3.8` m, `maxwidth < 2.5` m, or `maxlength < 12.0` m.
4. **Oneway Directionality:** Sets `forward_mode` / `backward_mode` (`mode.driving` vs. `mode.inaccessible`) from `oneway` tags.
5. **Placeholder Speed & Rate:** Assigns `forward_speed = 20.0`, `backward_speed = 20.0`, and `rate = 20.0 / 3.6` so `osrm-extract` retains every valid truck way.
6. **Intersection Turn Penalties (`process_turn`):** Applies `+5s` for turns $\ge 60^\circ$, `+15s` for sharp turns $\ge 90^\circ$, `+60s` for U-turns $\ge 170^\circ$, and `+10s` at traffic signals.

---

## 3. Historical Misconceptions About OSRM & How They Shaped Our Design

Understanding the **three misconceptions** we originally had about OSRM explains why `data_analysis/`, our PostgreSQL schema (`segment_osm_nodes`), and our delta customization pipeline look the way they do today.

### Misconception 1: Thinking OSRM Has a `(from_node_id, to_node_id)` CSV Lookup File
There were **two separate misconceptions** here:
1. **Misconception 1a (Thinking OSRM outputs an edge-lookup file):**
   - Older OSRM guides mention passing `--generate-edge-lookup` to `osrm-extract` to output a file mapping OSM ways to OSRM `(from_node_id, to_node_id)` pairs.
   - **Reality:** In modern OSRM ($\ge 5.7$), `--generate-edge-lookup` was deprecated into a **silent no-op** (`extractor_config.hpp`). OSRM accepts the flag without error but generates **no lookup file at all**.
2. **Misconception 1b (Thinking that lookup file is a CSV):**
   - Even in older OSRM versions where the flag worked, it wrote a binary dump, **never a CSV**.
- **What We Built Under That Assumption:**
  - We originally built a `NodeIdResolver` module designed to parse OSRM's "edge-lookup CSV" to map road segments to OSRM node IDs.
- **How Reality Changed Our Architecture:**
  - Because OSRM produces no lookup file, we wrote [`data_analysis/scripts/step0_build_segments_gpkg.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step0_build_segments_gpkg.py) using `pyosmium` to parse the `.osm.pbf` directly and replicate OSRM's exact intersection and barrier splitting rules into `segments.gpkg`.

---

### Misconception 2: Thinking `osrm-customize` Matches Intersection Endpoints `(source_node, target_node)`
- **What We Originally Thought:**
  - Since `speed` and `rate` are properties of an **EBG Node** (which represents a full intersection-to-intersection road segment), we assumed that passing a segment's first intersection node (`source_node`) and last intersection node (`target_node`) in `--segment-speed-file` would slow down that segment.
- **What We Built Under That Assumption:**
  - Under that belief, we thought storing only three things per segment in `road_segments` was sufficient: the segment geometry (`geom`), its first node (`source_node`), and its last node (`target_node`).
- **The Reality Inside OSRM:**
  - Internally, OSRM stores a segment's geometry as a chain of **consecutive intermediate GPS vertices** $n_1 \to n_2 \to n_3 \to \dots \to n_k$ (`7,079,017` sub-segments across `585,821` segments).
  - When `osrm-customize --segment-speed-file` runs, it looks up **every consecutive intermediate vertex pair `(n_i, n_{i+1})`** in the CSV and sums their durations and weights to compute the EBG node's total duration and weight.
  - If a curved segment has 15 vertices $(n_1, \dots, n_{15})$ and you only pass the intersection endpoints `(n_1, n_{15})` in the CSV, **OSRM ignores it completely (`0` matches)**!
- **How Reality Changed Our Architecture:**
  - We stored the full ordered vertex sequence (`way_nodes`) in `segments.gpkg` and added the **`segment_osm_nodes`** table (`segment_id, seq, osm_node_id` — `7,664,838` rows) to PostgreSQL so we can emit every consecutive `(n_i, n_{i+1})` pair for any segment.

```mermaid
flowchart TD
    SEG["Curved Road Segment Between Two Intersections<br/>OSM Vertices along geometry: n1 ──> n2 ──> n3 ──> n4 ──> n5"]
    WRONG["❌ Misconception 2: Pass Intersection Endpoints Only<br/>CSV: n1, n5, 10, 0.5<br/>OSRM looks up (n1,n2), (n2,n3), (n3,n4), (n4,n5) → 0 matches!"]
    RIGHT["✅ Reality: Emit All Consecutive Intermediate Pairs via segment_osm_nodes<br/>CSV:<br/>n1, n2, 10, 0.5<br/>n2, n3, 10, 0.5<br/>n3, n4, 10, 0.5<br/>n4, n5, 10, 0.5<br/>Result: All sub-segments matched & EBG segment updated!"]

    SEG --> WRONG
    SEG --> RIGHT
```

---

### Misconception 3: Thinking Omitted Nodes Reset Back to Base Speeds on Each Customization
- **What We Originally Thought:**
  - We thought that on every `osrm-customize` run, any node pair *not* present in `segment_weights.csv` automatically reverts back to its base speed from `osrm-extract`.
- **What We Built Under That Assumption:**
  - That assumption led us to believe we had to query PostgreSQL and send **all currently active disrupted segments** on every single customization webhook and 30-minute sync so existing disruptions wouldn't be wiped out.
- **The Reality Inside OSRM:**
  - `osrm-customize` opens `.osrm.ebg` and `.osrm.enw` in read-write mode and **mutates them in-place permanently on disk** for *only* the `(from_node, to_node)` pairs present in the CSV. Omitted segments keep whatever `speed` and `rate` they had from previous customizations!
- **How Reality Changed Our Architecture:**
  1. We can bake all `14,110,506` baseline `(base_speed, base_rate)` pairs into `.osrm.ebg` **once** on deployment day and then delete the baseline CSV files.
  2. When a new disruption occurs, we only need to send the **newly disrupted delta segments**.
  3. When a disruption decays or is deleted, we **explicitly send those restored segments with `(from_node, to_node, base_speed, base_rate)`** so OSRM overwrites their slowed values back to baseline.

| # | Misconception | What We Initially Built | True OSRM Behavior | Resulting Architecture |
| :- | :--- | :--- | :--- | :--- |
| **1** | **1a.** `osrm-extract` outputs a `(from_node, to_node)` lookup file.<br/>**1b.** That lookup file is a CSV. | `NodeIdResolver` to read an OSRM lookup CSV. | `--generate-edge-lookup` is a silent no-op in OSRM $\ge 5.7$; no file is created. | [`step0_build_segments_gpkg.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step0_build_segments_gpkg.py) parses `.osm.pbf` and splits ways into `segments.gpkg`. |
| **2** | Passing a segment's first & last intersection nodes `(source_node, target_node)` in the CSV slows down the EBG node. | Stored only `geom`, `source_node`, and `target_node` in `road_segments`. | OSRM matches every consecutive intermediate vertex pair `(n_i, n_{i+1})` along the segment (`14.11M` pairs). | Added `way_nodes` in `segments.gpkg` and the **`segment_osm_nodes`** table (`7.66M` rows) in PostgreSQL. |
| **3** | Nodes omitted from `segment_weights.csv` reset to base speed on each customization. | Sent **all active disrupted segments** on every customization. | `.osrm.ebg` is mutated **in-place permanently**; omitted nodes keep their previous values. | Bake baseline once on deploy; send **only newly disrupted segments** on incident creation and **restored `(base_speed, base_rate)`** on clearance. |

---

## 4. Current Router Implementation, Boundary with `data_analysis/`, & Day-1 Deployment

### 4.1 Where `data_analysis/` Ends and `router/` Begins
- **`data_analysis/` (Offline):** Starts with `ner_tagged.osm.pbf` and the raw satellite rasters (`DEM`, `ILSM`, `GloFAS`), computes `base_speed`, `base_rate`, and the 34 ML features for all `585,821` segments, loads them into PostgreSQL (`road_segments`, `segment_features`, `segment_osm_nodes`), and exports `router/data/processed/segment_weights_part1.csv` … `segment_weights_part6.csv`. **That is where `data_analysis/` ends.**
- **`router/` (Online):** Starts with `ner_tagged.osm.pbf` + `segment_weights_part1..6.csv` on deployment day, compiles the OSRM MLD graph, and thereafter listens for 4-column `(from_node, to_node, speed, rate)` delta updates from `server/` (via webhook) or RDS (via the 30-minute delta sync).

---

### 4.2 How Day-1 Deployment Works ([`deploy_router.sh`](file:///c:/Projects/PRAVAAH/Pravah/router/deploy_router.sh))

When deploying the router on EC2 (or locally via `./deploy_router.sh`), three design questions naturally arise:

1. **Why do we run a full `osrm-customize` immediately after `osrm-partition` on deployment day?**
   - Because `osrm-extract` runs `ner_truck_profile.lua` at the **OSM way level** (before segments exist), every road segment coming out of `osrm-extract` and `osrm-partition` initially has a uniform placeholder speed (`20 km/h`) and rate (`20/3.6`).
   - Running `osrm-customize` right after `osrm-partition` injects the true precomputed `(base_speed, base_rate)` for all `14,110,506` directed consecutive node pairs (`585,821` segments) into `.osrm.ebg` and `.osrm.enw`.
2. **Why was the baseline weights CSV split into 6 files (`segment_weights_part1..6.csv`)?**
   - All `14,110,506` directed `(from_node, to_node, base_speed, base_rate)` rows total **`476 MB`**.
   - Fetching `14.11M` rows from AWS RDS over the network during EC2 deployment would be slow and bandwidth-heavy, while a single `476 MB` file cannot be committed to GitHub (`100 MB` per-file limit).
   - Splitting the `14.11M` rows into **6 equal files (`79.36 MB` each)** allows them to be tracked directly in Git, pulled onto EC2 via `git pull`, and passed together to a single `osrm-customize` command (`--segment-speed-file part1.csv --segment-speed-file part2.csv ...`), which OSRM loads in parallel across threads in `~13s`.
3. **Why does `deploy_router.sh` delete `segment_weights_part1..6.csv` right after the initial customization?**
   - Because `osrm-customize` mutates `.osrm.ebg` and `.osrm.enw` **in-place permanently** (Misconception 3), once that initial customization completes, every segment's `base_speed` and `base_rate` is permanently baked into `.osrm.ebg` on disk.
   - The `476 MB` of CSV part files are never needed again on EC2 and are deleted immediately to save disk space. *(When testing locally in WSL, pass `KEEP_WEIGHT_PARTS=1 ./deploy_router.sh` to keep the git-tracked files in your working tree).*

```mermaid
flowchart TD
    DOWN["1. Stop Existing Containers (docker compose down)<br/>Prevents old osrm-routed from unlinking /dev/shm/osrm-0 on exit"]
    EXT["2. osrm-extract (~28s)<br/>Applies ner_truck_profile.lua hard exclusions & turn penalties on ner_tagged.osm.pbf"]
    PART["3. osrm-partition (~30s)<br/>Partitions .osrm.ebg into 4-level MLD cell hierarchy"]
    CUST["4. Initial Baseline osrm-customize (~35s)<br/>Loads segment_weights_part1..6.csv (14.11M pairs)<br/>Permanently bakes (base_speed, base_rate) into .osrm.ebg<br/>Deletes part1..6.csv on EC2 to free 476 MB"]
    SHM["5. osrm-datastore (~7s)<br/>Loads customized graph into POSIX shared memory (/dev/shm/osrm-0)"]
    UP["6. Start osrm-routed (:5000) & nginx + FastAPI (:8080)<br/>Serves live MLD routing queries from shared memory"]

    DOWN --> EXT --> PART --> CUST --> SHM --> UP
```

---

### 4.3 Walk-Through of the Implemented Code in `router/`

| File | What Is Implemented |
| :--- | :--- |
| **[`profiles/ner_truck_profile.lua`](file:///c:/Projects/PRAVAAH/Pravah/router/profiles/ner_truck_profile.lua)** | Minimal V2 16-tonne truck Lua profile for `osrm-extract`. Enforces hard highway/service exclusions, legal HGV access tags, physical truck limits (`16t`, `3.8m` height, `2.5m` width, `12m` length), `oneway` modes, `20 km/h` extraction placeholder, and intersection turn penalties (`+5s` $\ge 60^\circ$, `+15s` $\ge 90^\circ$, `+60s` $\ge 170^\circ$ U-turn). |
| **[`osrm/docker-compose.yml`](file:///c:/Projects/PRAVAAH/Pravah/router/osrm/docker-compose.yml)** | Defines the 6 OSRM services sharing `/dev/shm` (`ipc: host`):<br/>• `osrm-extract`, `osrm-partition`, and `osrm-customize` (loads `segment_weights_part1..6.csv` on initial deploy)<br/>• `osrm-customize-weights` (loads delta `segment_weights.csv` on live updates)<br/>• `osrm-datastore` (hot-swaps `/dev/shm/osrm-0`)<br/>• `osrm-routed` (runs `osrm-routed --algorithm mld --shared-memory=1` on `:5000`). |
| **[`deploy_router.sh`](file:///c:/Projects/PRAVAAH/Pravah/router/deploy_router.sh)** | End-to-end deployment script: stops old containers, runs `extract` $\to$ `partition` $\to$ 6-part baseline `customize`, deletes part files (unless `KEEP_WEIGHT_PARTS=1`), loads `/dev/shm` via `datastore`, starts `osrm-routed` & `nginx`, and runs a Guwahati $\to$ Shillong verification test. |
| **[`api/main.py`](file:///c:/Projects/PRAVAAH/Pravah/router/api/main.py)** | FastAPI control-plane entrypoint (`:8080`), mounting `/health`, `/route`, and `/webhook`. |
| **[`api/routes/route.py`](file:///c:/Projects/PRAVAAH/Pravah/router/api/routes/route.py)** | `GET /route` — Proxies queries to `osrm-routed` (`/route/v1/driving/{coords}?overview=full&geometries=geojson&annotations=nodes,duration,distance,weight`) and returns route geometry, honest `duration` (ETA), and `weight`. |
| **[`api/routes/webhook.py`](file:///c:/Projects/PRAVAAH/Pravah/router/api/routes/webhook.py)** | `POST /webhook/segments` — Receives delta or restored segment overrides `(from_node, to_node, speed, rate)` from `server/`, writes 4-column headerless `data/processed/segment_weights.csv`, and invokes `trigger_customize.py`. |
| **[`pipeline/trigger_customize.py`](file:///c:/Projects/PRAVAAH/Pravah/router/pipeline/trigger_customize.py)** | Acquires a file lock (`/tmp/osrm_customize.lock`) to prevent concurrent customizations, runs `docker compose run --rm osrm-customize-weights`, and runs `docker compose run --rm osrm-datastore` for zero-downtime shared-memory hot-swap. |
| **[`pipeline/sync_disruptions.py`](file:///c:/Projects/PRAVAAH/Pravah/router/pipeline/sync_disruptions.py)** | Periodic 30-minute delta sync job. Queries RDS `road_segments` $\bowtie$ `segment_state` $\bowtie$ `segment_osm_nodes` for segments with `st.updated_at >= NOW() - INTERVAL '35 minutes'` (capturing both newly disrupted segments and segments recently restored to `base_speed, base_rate`), writes 4-column `segment_weights.csv`, and triggers customization (or skips if `0` segments changed). |

### Directory Structure
```text
router/
├── README.md                          # This guide (Philosophy, OSRM Internals, Misconceptions, Code)
├── deploy_router.sh                   # Day-1 build, 6-part baseline customize, datastore & startup script
├── requirements.txt                   # FastAPI & psycopg2 dependencies
├── api/
│   ├── main.py                        # FastAPI entrypoint (:8080)
│   └── routes/
│       ├── health.py                  # GET /health
│       ├── route.py                   # GET /route
│       └── webhook.py                 # POST /webhook/segments (writes 4-col segment_weights.csv)
├── nginx/
│   └── router.conf                    # Reverse proxy config (50M body limit for webhook payloads)
├── osrm/
│   └── docker-compose.yml             # OSRM MLD container definitions
├── pipeline/
│   ├── sync_disruptions.py            # 30-min delta sync (queries 35-min updated_at window in RDS)
│   └── trigger_customize.py           # Runs osrm-customize-weights + osrm-datastore with lockfile
├── profiles/
│   └── ner_truck_profile.lua          # V2 minimal 16t-truck Lua profile (exclusions + turn penalties)
└── data/
    ├── raw/
    │   └── ner_tagged.osm.pbf         # (Gitignored) North-East India OSM PBF
    └── processed/
        ├── segment_weights_part1..6.csv # (Git-tracked, 6 × 79.36 MB) 14.11M baseline (u,v,speed,rate)
        ├── segment_weights.csv        # (Runtime) Latest 4-col delta overrides from webhook/sync
        └── *.osrm.*                   # (Runtime) Compiled OSRM MLD graph files
```
