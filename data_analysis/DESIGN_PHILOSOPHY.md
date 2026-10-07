# PRAVAH Routing & Data Analysis — Design Philosophy & Plan of Action

> **Purpose of This Document**
>
> This document captures the engineering reasoning behind our routing and data-analysis architecture: what bugs and observations triggered the redesign, how we separate **path avoidance (`rate`)** from **travel time (`speed`)**, how we model **susceptibility vs. annual risk vs. live disruptions**, what actually exists inside the OpenStreetMap PBF versus what we had to derive from satellite rasters, and how those insights translated into our 12-step implementation plan.
>
> Related documents:
> - **[`data_analysis/README.md`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/README.md)** — Inside-out guide to the offline feature engineering pipeline (`step0` through `step11`).
> - **[`router/README.md`](file:///c:/Projects/PRAVAAH/Pravah/router/README.md)** — OSRM internals, historical misconceptions, day-1 deployment, and live router implementation.

---

## Table of Contents

1. [The Two Bugs That Triggered the Redesign](#1-the-two-bugs-that-triggered-the-redesign)
2. [Core Routing Philosophy: What Affects `rate` vs. What Affects `speed`](#2-core-routing-philosophy-what-affects-rate-vs-what-affects-speed)
3. [The 3-Layer Hazard Mental Model: Threshold $\to$ Frequency $\to$ Live Weather](#3-the-3-layer-hazard-mental-model-threshold--frequency--live-weather)
4. [Functional Dependency Tree (`a = f(x, y, z)`)](#4-functional-dependency-tree-a--fx-y-z)
5. [Auditing the Raw OSM PBF: What Exists vs. What Was NULL vs. What We Derived](#5-auditing-the-raw-osm-pbf-what-exists-vs-what-was-null-vs-what-we-derived)
6. [System Boundaries: Where `data_analysis`, `router`, and `server` Start and End](#6-system-boundaries-where-data_analysis-router-and-server-start-and-end)
7. [The 12-Step Plan of Action](#7-the-12-step-plan-of-action)

---

## 1. The Two Bugs That Triggered the Redesign

### Bug 1: The "Dishonest ETA" Problem
While testing routes across North-East India, we noticed that the router was reporting completely unrealistic travel times — for example, **Guwahati to Jorhat (`308 km`) showing `13 hr 45 min`**, and **Silchar to Jorhat (`405 km`) showing `39 hr 27 min`**, whereas actual driving time is `5–6 hours`.

**Root cause analysis:**
1. Previously, we tried to handle **both** *road slowdown* and *route avoidance* using a single variable: segment `speed`.
2. Whenever a road was risky or had an impassable disruption, we set `speed = 1.0 km/h` (instead of `0`, so that if a user dropped a pin inside a disrupted zone, OSRM could still route out of the zone rather than failing with `NoRoute`).
3. Furthermore, our webhook was passing a **3-column CSV** (`from_node, to_node, speed`) to `osrm-customize --segment-speed-file`. In OSRM's C++ parser, passing 3 columns overwrites **both** `duration` (ETA) and `weight` (path cost) from `speed`.
4. As a result, whenever a truck was forced to traverse even `5–8 km` of a `1.0 km/h` road (or a road whose speed was artificially lowered to discourage routing), OSRM added **5 to 8 fake hours** to the ETA!

### Bug 2: "Ghost `1.0 km/h` Edges" After Disruption Deletion
Even after we deleted all active disruptions from the database and sent an empty `segment_weights.csv` to the router, the ETAs on EC2 **remained stuck at `13 hr 45 min` and `39 hr 27 min`**!

**Root cause analysis:**
- We originally assumed that `osrm-customize` resets any node pair *not* listed in `segment_weights.csv` back to its initial extraction speed.
- In reality, `osrm-customize` mutates `ner_tagged.osrm.ebg` and `.osrm.enw` **in-place on disk**. OSRM does not remember original speeds or rates; once a segment is set to `1.0 km/h`, it stays at `1.0 km/h` forever until a new customization explicitly passes `(from_node, to_node, base_speed, base_rate)` to restore it.

---

## 2. Core Routing Philosophy: What Affects `rate` vs. What Affects `speed`

OSRM's Multi-Level Dijkstra (MLD) engine maintains two independent quantities on every road segment of length $L$:
- **`duration` (ETA in seconds):** $\text{duration} = \frac{L}{\text{speed} / 3.6}$ — how long the trip takes *if* the truck drives on this segment.
- **`weight` (Path cost minimized by Dijkstra):** $\text{weight} = \frac{L}{\text{rate}}$ — how much OSRM prefers or avoids this segment when choosing a route (`rate` is in the denominator: **smaller `rate` $\implies$ larger `weight` $\implies$ stronger avoidance**).

Because `osrm-customize --segment-speed-file` supports a **4-column CSV** (`from_node, to_node, speed, rate`), we can control **path avoidance (`rate`)** and **physical travel speed (`speed`)** independently:

| Situation / Factor | Does It Affect `rate` (Avoidance)? | Does It Affect `speed` (ETA)? | Reasoning |
| :--- | :---: | :---: | :--- |
| **1. Static Hazard (`disaster_proneness`)** | **Yes** (lowers `base_rate`) | **No** | A landslide-prone cliff highway that is currently open still allows a truck to drive at normal highway speed (`base_speed`), so ETA must stay honest. Lowering `base_rate` makes OSRM prefer a safer valley alternative when one exists. |
| **2. Escape Topology (`ease_of_rerouting`)** | **Yes** (lowers `base_rate`) | **No** | A 20 km mountain road with zero side-roads (`ease_of_rerouting` $\approx 0$) is a trap if a blockage occurs ahead. We penalize its `base_rate` so OSRM prefers flexible corridors with nearby escape junctions, without altering ETA. |
| **3. Physical Road & Terrain (`highway`, `surface`, `avg_slope`, `curvature`)** | **Yes** (since $\text{base\_rate} \propto \text{base\_speed}$) | **Yes** (`base_speed`) | Steep hill climbs, hairpin bends, and unpaved surfaces physically slow down a 16-tonne truck in both ETA (`base_speed`) and baseline path preference (`base_rate`). |
| **4. Probable / Predicted Disruption (ML forecast or heavy rain warning)** | **Yes** (lowers `current_rate`) | **No** (`current_speed = base_speed`) | If a flood or landslide is **predicted** (probable, not yet observed), the road is not physically blocked right now. Lowering `current_rate` tells OSRM to detour around the probable hazard zone if possible, while keeping `current_speed` untouched so ETA is not corrupted if the truck must pass through. |
| **5. Observed Disruption (Actual flood, mudslide, or roadblock)** | **Yes** (drops `current_rate` near `0.01` if impassable, or scales down by severity) | **Yes** (reduces `current_speed` based on **disaster type & physical slowdown**) | When a disruption is physically happening on the road, `current_rate` is dropped sharply so OSRM detours around it, while `current_speed` is reduced according to how much that specific **disaster type** physically slows a truck down. Even if a road is marked impassable (`current_rate = 0.01`), we don't need a fake `1.0 km/h` speed hack to force a detour—the near-zero `rate` already forces the detour! |

---

## 3. The 3-Layer Hazard Mental Model: Threshold $\to$ Frequency $\to$ Live Weather

Early on, we noticed a flaw in using raw DEM features (like high slope or elevation) directly as "static risk": high slope correlates strongly with landslides, whereas flat low-lying terrain correlates with floods. Using raw slope directly made mountain roads look risky and floodplains look completely safe!

Instead, we separated hazard modeling into **three physical layers**:

1. **Factor 1 — Inherent Road-Specific Susceptibility (The Critical Threshold):**
   - Area-wide susceptibility rasters tell us about the surrounding 90m–100m cell, not the road structure itself (e.g., a road on a high bridge deck over a river is immune to shallow pooling; a road inside a bored rock tunnel is immune to surface debris slides).
   - Therefore, we combine **DEM terrain + OSM water/structure geometry + susceptibility rasters** to answer:
     - **For Flood ($H_{\text{crit}}$):** *How much water accumulation is needed for this specific road segment to get flooded?* (Depends on height above nearest river `hand_proxy_m`, distance to river `dist_to_water_m`, local depression depth `tpi_500m_min`, wetness `twi_proxy`, road slope `avg_slope`, highway embankment height, and `is_bridge`).
     - **For Landslide ($R_{\text{crit, slide}}$):** *How much rainfall/moisture trigger is needed for the slope above this specific road segment to fail?* (Depends on 100m ILSM susceptibility `gsi_susceptibility`, buffered hillside slope `max_slope_buffer_deg`, perpendicular cut-slope `cross_slope_deg`, gully concavity `min_plan_curvature`, runout distance `dist_to_high_ls_m`, and `is_tunnel`).
2. **Factor 2 — Climatological / Hydrological Frequency (Static Annual Risk):**
   - Given the critical threshold from Factor 1, **how often in a year do hydrological/monsoon conditions on that segment actually reach that threshold?**
   - **For Flood (`flood_risk`):** Evaluated by checking where the segment's critical water depth sits along the Copernicus JRC GloFAS Return-Period flood depth curves (`RP10`, `RP20`, `RP50`, `RP100`, `RP500`).
   - **For Landslide (`landslide_risk`):** Evaluated by combining the segment's mechanical failure threshold with orographic monsoon exposure (`monsoon_aspect_score`).
   - *Crucial Insight:* **How deep or violent a flood is once it happens is `speed` content; how likely/often water reaches the road's flooding threshold is `rate` content (`flood_risk`).**
3. **Factor 3 — Live / Short-Term Weather Materialization (Runtime ML & Disruption Logger):**
   - Rainfall over the past few days and forecasts over the next $k$ hours materialize the static susceptibility into the **live probability of a flood or landslide in the next 24 hours**, which updates `disruption_driven_penalty_score` $\to$ `current_rate` (and `current_speed` once observed).

---

## 4. Functional Dependency Tree (`a = f(x, y, z)`)

To see why the `data_analysis/` pipeline computes the exact columns it does, here is the top-down functional dependency tree from OSRM's routing objective down to raw geospatial inputs:

```text
1. OSRM Edge Costs (per directed segment of length L):
   duration = f(L, current_speed)
   weight   = f(L, current_rate)

2. Live Speed & Rate (updated at runtime when disruptions occur or decay):
   current_speed = f(base_speed, observed_disaster_type, observed_severity)
   current_rate  = f(base_rate, disruption_driven_penalty_score)
     where disruption_driven_penalty_score = f(is_observed_vs_predicted, disruption_probability_or_severity)

3. Baseline Speed & Rate (precomputed offline in data_analysis/):
   base_speed = f(highway, surface, maxspeed, lanes, avg_slope, curvature_deg_per_km)
   base_rate  = f(base_speed, disaster_proneness, ease_of_rerouting, highway_class_penalty)

4. Topological Flexibility (can a 16t truck escape onto another truck road if blocked ahead?):
   ease_of_rerouting = f(shared_node_segments_count, dist_to_uturn_m, is_bridge, is_tunnel)
     where shared_node_segments_count & dist_to_uturn_m are computed on the truck-reroutable
     graph (excluding highway IN {'track', 'service'})

5. Combined Structural Hazard:
   disaster_proneness = f(landslide_risk, flood_risk)

6. Landslide & Flood Static Risk (Factor 1 Critical Threshold -> Factor 2 Annual Frequency):
   landslide_risk = f(
       gsi_susceptibility,         # 100m IIT-D ILSM landslide probability raster
       dist_to_high_ls_m,          # Euclidean distance to ILSM >= 0.60 runout zone
       high_risk_chunk_count,      # Number of <=100m sub-chunks with slope > 25° & ILSM > 0.40
       max_slope_buffer_deg,       # Max hillside slope within 150m of road (from 90m MERIT DEM)
       p90_slope_buffer_deg,       # 90th-percentile buffered slope along segment
       cross_slope_deg,            # Terrain slope perpendicular to road bearing
       min_plan_curvature,         # Concave debris-chute / gully curvature
       monsoon_aspect_score,       # SSW monsoon-facing aspect alignment
       is_tunnel                   # Bored tunnel immunity gate
   )

   flood_risk = f(
       hand_proxy_m,               # Height Above Nearest Drainage channel (MERIT DEM + OSM water)
       dist_to_water_m,            # Euclidean distance to nearest OSM river/stream/waterbody
       tpi_500m_min,               # Local depression depth within 500m radius
       tpi_2km_min,                # Valley-scale lowness within 2km radius
       twi_proxy,                  # Topographic Wetness Index (upslope catchment pooling)
       avg_slope,                  # Longitudinal road grade (flat roads pool water)
       glofas_rp10..500_depth_m,   # 90m Copernicus JRC GloFAS return-period flood depths
       highway,                    # Embankment elevation proxy by road class
       is_bridge                   # Bridge deck clearance immunity gate
   )
```

---

## 5. Auditing the Raw OSM PBF: What Exists vs. What Was NULL vs. What We Derived

Before deciding what should live in `ner_truck_profile.lua` versus offline Python feature engineering, we audited all `585,821` physical road segments extracted from `north-eastern-zone-260907.osm.pbf`:

| Requirement | OSM PBF Tag(s) | Present in PBF | **NULL in PBF** | Engineering Decision |
| :--- | :--- | :---: | :---: | :--- |
| **Road Class & Oneway** | `highway`, `oneway` | **`100.00%`** | **`0.00%`** | Used in both Lua and Python as the primary backbone for truck passability and directionality. |
| **Bridge & Tunnel Spans** | `bridge`, `tunnel` | `13,132` bridges (`2.24%`), `402` tunnels (`0.07%`) | **`0.00%`** | Extracted from PBF to gate flood immunity on elevated bridges and landslide immunity inside tunnels. |
| **Legal Access & Dimensions** | `access`, `hgv`, `maxweight`, `maxheight`, `maxwidth` | `1,389` ways excluded (`0.17%` of segs) | **`>99.8%`** | Checked in `ner_truck_profile.lua` as hard exclusions whenever tagged in OSM. |
| **Posted Speed Limit** | `maxspeed` | `0.55%` (`3,221` segs) | **`99.45%`** | Almost completely missing in NER OSM. Cannot rely on `maxspeed`; we compute `base_speed` from `highway` class + physical modifiers, using `maxspeed` only as an upper cap when present. |
| **Pavement Surface** | `surface`, `tracktype` | `7.30%` (`42,785` segs) | **`92.70%`** | Use explicit `surface` tag where present (`7.30%`) and infer fallback from `highway` class for the remaining `92.70%`. |
| **Hill Grade (`avg_slope`)** | *(Not in OSM)* | `0.00%` in PBF | **`100.00%` in PBF** | **Derived with `100%` coverage (`0%` NULL)** by sampling the 90m MERIT DEM along every segment's $\le 100\text{m}$ sub-chunks. |
| **Hairpin Curvature (`curvature_deg_per_km`)** | *(Not in OSM)* | `0.00%` in PBF | **`100.00%` in PBF** | **Derived with `100%` coverage (`0%` NULL)** by summing horizontal vertex deflection angles along each segment's WKB `LineString` in `segments.gpkg`. |

---

## 6. System Boundaries: Where `data_analysis`, `router`, and `server` Start and End

```mermaid
flowchart LR
    subgraph DA["1. data_analysis/ (Offline Feature Engine)"]
        DA_WORK["• Splits PBF into 585,821 segments (segments.gpkg)<br/>• Samples DEM, Waterways, ILSM 100m, GloFAS 90m<br/>• Computes disaster_proneness, ease_of_rerouting,<br/>  base_speed, and base_rate<br/>• Exports 6-part segment_weights_part1..6.csv"]
    end

    subgraph DB["2. PostgreSQL / RDS + server/ (Disruption Logger)"]
        DB_WORK["• Stores road_segments, segment_features, segment_osm_nodes<br/>• Calculates current_speed & current_rate when<br/>  predicted or observed disruptions occur/decay<br/>• Sends ONLY delta/restored (u, v, speed, rate) to router"]
    end

    subgraph RT["3. router/ (OSRM MLD Engine)"]
        RT_WORK["• Extracts PBF with minimal ner_truck_profile.lua<br/>• Bakes 14.11M baseline (base_speed, base_rate) once on deploy<br/>• Applies live 4-column delta updates in-place to .osrm.ebg<br/>• Serves /route with honest duration (ETA) & risk-aware weight"]
    end

    DA --> DB --> RT
    DA -->|"segment_weights_part1..6.csv<br/>(Day-1 Deploy)"| RT
```

- **`data_analysis/`** owns all raster math, topology analysis, `base_speed`, and `base_rate`. Its job ends once `segment_features_mega.csv` is synced to PostgreSQL and `segment_weights_part1..6.csv` are generated.
- **`server/` (Disruption Logger & Backend)** owns translating live incidents and ML predictions into `current_speed` and `current_rate`, and sending delta/restored node pairs to the router.
- **`router/`** does not know how `base_rate` or `current_rate` were calculated; it simply ingests `(from_node, to_node, speed, rate)` pairs and updates `.osrm.ebg` via `osrm-customize`.

---

## 7. The 12-Step Plan of Action

This philosophy was executed in 12 concrete steps across `data_analysis/` and `router/`:

1. **Build Physical Segment Graph ([`step0_build_segments_gpkg.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step0_build_segments_gpkg.py)):** Parse the `.osm.pbf` directly and split ways at every intersection and barrier node into `585,821` physical segments (`segments.gpkg`), preserving the exact ordered vertex list (`way_nodes`).
2. **Extract DEM & Waterway Features on $\le 100\text{m}$ Sub-Chunks ([`step2_dem_waterway_features.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step2_dem_waterway_features.py)):** Compute `tpi_500m_min`, `tpi_2km_min`, `avg_slope`, `twi_proxy`, `dist_to_water_m`, `hand_proxy_m`, `max_slope_buffer_deg`, `p90_slope_buffer_deg`, `cross_slope_deg`, `min_plan_curvature`, and `monsoon_aspect_score`.
3. **Download & Crop High-Resolution Hazard Rasters ([`step3_download_rasters.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step3_download_rasters.py)):** Fetch the 100m IIT-D ILSM landslide probability raster and 90m Copernicus JRC GloFAS flood return-period depth rasters (`RP10..RP500`) cropped to the NER bounding box.
4. **Compute Segment Landslide Susceptibility & Static Risk ([`step4_landslide_risk.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step4_landslide_risk.py)):** Compute `gsi_susceptibility`, `dist_to_high_ls_m`, `high_risk_chunk_count`, `is_landslide_candidate`, and `landslide_risk` $\in [0, 1]$.
5. **Compute Segment Flood Susceptibility & Static Risk ([`step5_flood_risk.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step5_flood_risk.py)):** Compute critical water depth threshold $H_{\text{crit}}$ (`flood_susceptibility`), evaluate exceedance against GloFAS `RP10..RP500`, and write `is_flood_candidate` and `flood_risk` $\in [0, 1]$.
6. **Define Dominance-Gated Hazard Combination Rule:** Formulate the combination of `landslide_risk` and `flood_risk` so one-sided hazards are not diluted by averaging while dual-hazard segments receive a cumulative boost.
7. **Compute `disaster_proneness` ([`step7_disaster_proneness.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step7_disaster_proneness.py)):** Apply the dominance-gated formula across all `585,821` segments.
8. **Compute Truck-Valid `ease_of_rerouting` ([`step8_ease_of_rerouting.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step8_ease_of_rerouting.py)):** Build the truck-capable road graph (excluding `track` and `service` ways from acting as escape branches) and compute `shared_node_segments_count`, multi-source Dijkstra `dist_to_uturn_m`, and `ease_of_rerouting` $\in [0, 1]$.
9. **Compute Risk- & Topology-Penalized `base_rate` ([`step9_base_rate.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step9_base_rate.py)):** Initialize `disruption_driven_penalty_score = 0` and compute `base_rate` and `current_rate = base_rate`.
10. **Compute 4-Layer Truck `base_speed` & Sync to RDS ([`step10_base_speed.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step10_base_speed.py)):** Extract `curvature_deg_per_km` from `segments.gpkg`, compute 4-layer `base_speed` (`highway` $\times$ `surface` $\times$ `avg_slope` $\times$ `curvature`), refresh `base_rate` with the `2.5×` `track`/`service` class penalty, and bulk-load `road_segments`, `segment_features`, and `segment_osm_nodes` into PostgreSQL.
11. **Export 6-Part 4-Column Baseline Weights ([`step11_generate_baseline_weights.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step11_generate_baseline_weights.py)):** Expand all `585,821` segments via `way_nodes` into `14,110,506` directed `(from_node, to_node, base_speed, base_rate)` rows split across `router/data/processed/segment_weights_part1..6.csv`.
12. **Simplify `ner_truck_profile.lua` & Deploy 4-Column OSRM MLD Pipeline ([`router/deploy_router.sh`](file:///c:/Projects/PRAVAAH/Pravah/router/deploy_router.sh)):** Strip way-level speed/risk approximations out of Lua, bake the 6-part baseline weights into `.osrm.ebg` during `deploy_router.sh`, and update `webhook.py` and `sync_disruptions.py` to apply 4-column delta/restoration updates.
