# PRAVAH Data Analysis & Feature Engineering Engine (`data_analysis/`)

> **System Documentation Map**
> - **[`data_analysis/DESIGN_PHILOSOPHY.md`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/DESIGN_PHILOSOPHY.md)** — Full design thinking log, why we decoupled `rate` and `speed`, PBF data audit, and the 12-step plan of action.
> - **[`data_analysis/README.md`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/README.md) *(this document)*** — Inside-out guide to the offline geospatial feature engineering pipeline (`step0` through `step11`).
> - **[`router/README.md`](file:///c:/Projects/PRAVAAH/Pravah/router/README.md)** — Routing philosophy (`a = f(x, y, z)`), OSRM fundamentals & internals, historical misconceptions, day-1 deployment, and the implemented router codebase.

---

## Table of Contents

1. [Overview & Feature Engineering Targets (`base_speed`, `base_rate`, & ML Features)](#1-overview--feature-engineering-targets-base_speed-base_rate--ml-features)
2. [Master End-to-End Data Transformation Flowchart](#2-master-end-to-end-data-transformation-flowchart)
3. [Stage 0: From OSM Ways to Physical Road Segments (`step0_build_segments_gpkg.py`)](#3-stage-0-from-osm-ways-to-physical-road-segments-step0_build_segments_gpkgpy)
4. [Stage 1: DEM Terrain, Hydrology & The 100m Chunk Sampling Rule (`step2_dem_waterway_features.py`)](#4-stage-1-dem-terrain-hydrology--the-100m-chunk-sampling-rule-step2_dem_waterway_featurespy)
5. [Stage 2: High-Resolution Hazard Rasters (`step3_download_rasters.py`)](#5-stage-2-high-resolution-hazard-rasters-step3_download_rasterspy)
6. [Stage 3: Landslide Susceptibility & Static Risk (`step4_landslide_risk.py`)](#6-stage-3-landslide-susceptibility--static-risk-step4_landslide_riskpy)
7. [Stage 4: Flood Susceptibility & Static Risk (`step5_flood_risk.py`)](#7-stage-4-flood-susceptibility--static-risk-step5_flood_riskpy)
8. [Stage 5: Dominance-Gated `disaster_proneness` (`step7_disaster_proneness.py`)](#8-stage-5-dominance-gated-disaster_proneness-step7_disaster_pronenesspy)
9. [Stage 6: Truck-Aware Topological `ease_of_rerouting` (`step8_ease_of_rerouting.py`)](#9-stage-6-truck-aware-topological-ease_of_rerouting-step8_ease_of_reroutingpy)
10. [Stage 7: 4-Layer Truck `base_speed` & Risk-Penalized `base_rate` (`step10` & `step9`)](#10-stage-7-4-layer-truck-base_speed--risk-penalized-base_rate-step10--step9)
11. [Stage 8: Exporting Consecutive Vertex Pairs for OSRM (`step11_generate_baseline_weights.py`)](#11-stage-8-exporting-consecutive-vertex-pairs-for-osrm-step11_generate_baseline_weightspy)
12. [Database Architecture (`road_segments`, `segment_features`, `segment_osm_nodes`)](#12-database-architecture-road_segments-segment_features-segment_osm_nodes)
13. [Directory Structure & Execution Order](#13-directory-structure--execution-order)

---

## 1. Overview & Feature Engineering Targets (`base_speed`, `base_rate`, & ML Features)

PRAVAH routes **16-tonne Gross Vehicle Weight (GVW) logistics trucks** (`height = 3.8m`, `width = 2.5m`, `length = 12.0m`) across **North-East India (NER)** — covering Assam, Arunachal Pradesh, Meghalaya, Nagaland, Manipur, Mizoram, Tripura, and Sikkim (`88.0°E–97.5°E`, `21.5°N–29.5°N`).

The offline pipeline in `data_analysis/` processes raw OpenStreetMap geometry, 90m MERIT DEM terrain, 100m IIT-D landslide susceptibility, and 90m Copernicus JRC GloFAS flood return-period rasters across **`585,821` physical road segments** to produce three core outputs:

1. **`base_speed` ($\text{km/h}$ — Physical Truck Speed for ETA):**
   - Models the true physical speed of a 16-tonne truck when the road is clear, combining highway class, pavement surface, DEM hill grade (`avg_slope`), and horizontal switchback curvature (`curvature_deg_per_km`).
2. **`base_rate` ($\text{m/s}$-equivalent — Risk- & Topology-Penalized Routing Rate for Path Selection):**
   - Starts from unpenalized $\text{base\_speed} / 3.6$ and discounts it by **structural hazard (`disaster_proneness`)** and **topological trap risk (`ease_of_rerouting`)** so the router naturally prefers safer, better-connected corridors without distorting the truck's ETA (`duration`). *(See **[`../router/README.md#3-how-we-use-osrms-capabilities-for-pravah`](file:///c:/Projects/PRAVAAH/Pravah/router/README.md#3-how-we-use-osrms-capabilities-for-pravah)** for how OSRM uses `speed` vs. `rate` internally).*
3. **34 Segment-Level Terrain, Hydrological & Geotechnical Features (`segment_features`):**
   - Stored in PostgreSQL to power the live 24-hour Flood and Landslide ML prediction models (`Model 1` and `Model 2`).

---

## 2. Master End-to-End Data Transformation Flowchart

```mermaid
flowchart TD
    subgraph RAW["1. Raw Geospatial Inputs (data_analysis/data/raw_rasters/)"]
        PBF["OpenStreetMap NER Extract<br/>north-eastern-zone-260907.osm.pbf<br/>(2.30M ways, 19.7M nodes)"]
        DEM["MERIT Hydro Conditioning DEM (90m)<br/>ner_merit_dem.tif<br/>(Elevation, Slope, Aspect, Curvature, TPI, TWI)"]
        ILSM["IIT Delhi Landslide Map (100m)<br/>ner_ilsm_100m_probability.tif<br/>(Empirical Landslide Probability [0..1])"]
        GLOFAS["Copernicus JRC GloFAS Flood Maps (90m)<br/>ner_glofas_rp{10,20,50,100,200,500}_depth.tif<br/>(6 Return-Period Flood Depths in metres)"]
    end

    subgraph STAGE0["2. Graph Topology & Segment Splitting"]
        S0["step0_build_segments_gpkg.py<br/>Splits OSM ways at intersections & barriers<br/>into 585,821 physical segments"]
        GPKG[("segments.gpkg<br/>• ways (285,323)<br/>• way_nodes (14.1M vertices)<br/>• segments (585,821 physical)")]
        PBF --> S0 --> GPKG
    end

    subgraph STAGES1_6["3. Physical, Hazard & Topological Feature Engineering (<=100m Sub-Chunk Sampling)"]
        S2["step2_dem_waterway_features.py<br/>• <=100m chunk sampling (3.18M chunks)<br/>• OSM waterway rasterization + EDT<br/>• HAND, TPI, TWI, buffered slope, cross-slope"]
        S4["step4_landslide_risk.py<br/>• F1: Terrain mechanics<br/>• F2: ILSM 100m probability<br/>• F3: Runout distance EDT + chunk count<br/>• Tunnel immunity & ML candidate gating"]
        S5["step5_flood_risk.py<br/>• F1: HAND + water dist + TPI + TWI<br/>• F2: GloFAS RP10..RP500 vs 0.6m truck wading limit<br/>• Bridge/hillside immunity & ML candidate gating"]
        S7["step7_disaster_proneness.py<br/>Dominance-gated cumulative hazard:<br/>D + 0.30 * S * I(D >= 0.25)"]
        S8["step8_ease_of_rerouting.py<br/>Truck-passable escape graph (excludes track/service):<br/>• shared_node_segments_count<br/>• Multi-source Dijkstra dist_to_uturn_m"]
        S9["step9_base_rate.py & step10_base_speed.py<br/>• 4-layer physical truck base_speed<br/>• Risk- & topology-penalized base_rate"]

        GPKG --> S2
        DEM --> S2
        PBF --> S2
        S2 --> S4
        ILSM --> S4
        S4 --> S5
        GLOFAS --> S5
        S5 --> S7 --> S8 --> S9
    end

    MEGA[("segment_features_mega.csv<br/>585,821 segments × 44 columns")]
    S9 --> MEGA

    subgraph DOWNSTREAM["4. Downstream Deployment Targets"]
        RDS[("AWS RDS PostgreSQL / PostGIS<br/>• road_segments (routing + GIS)<br/>• segment_features (34 ML/terrain cols)<br/>• segment_osm_nodes (vertex sequence)")]
        S11["step11_generate_baseline_weights.py<br/>Expands 585,821 segments via way_nodes into<br/>14,110,506 directed (from_node, to_node, speed, rate) pairs"]
        PARTS["router/data/processed/<br/>segment_weights_part1..6.csv<br/>(6 × 79.36 MB)"]
        OSRM["OSRM MLD Engine<br/>osrm-extract → osrm-partition →<br/>osrm-customize → osrm-datastore → osrm-routed"]

        MEGA --> RDS
        MEGA --> S11
        GPKG --> S11
        S11 --> PARTS --> OSRM
    end
```

---

## 3. Stage 0: From OSM Ways to Physical Road Segments (`step0_build_segments_gpkg.py`)

### Nuance 1: Why an OpenStreetMap "Way" is NOT a Road Segment
In OpenStreetMap, a **way** (`way_id`) is a polyline drawn by a human mapper. A single OSM way on National Highway 27 (`NH-27`) might run continuously for **35 kilometres** across 80 village intersections, 12 bridges, and both flat valley floor and steep hill climbs. Conversely, another OSM way might be a 40-metre bridge span.
- If we computed one slope, one flood risk, or one speed per **OSM way**, a 500-metre landslide zone on a 35 km highway way would either get averaged out to zero or force us to close all 35 km of the highway!
- Internally, OSRM splits OSM ways at every **intersection** into **segments** (Node-Based Graph edges).

### Nuance 2: Why We Must Replicate OSRM's Exact Splitting Rules
In OSRM $\ge 5.7$, the `--generate-edge-lookup` flag was deprecated and produces no output file. Yet when we run `osrm-customize --segment-speed-file`, OSRM expects speeds and rates keyed by **consecutive OSM node ID pairs `(from_osm_node_id, to_osm_node_id)`**.

Therefore, [`step0_build_segments_gpkg.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step0_build_segments_gpkg.py) parses the raw `.osm.pbf` in two passes using `pyosmium` and applies the **exact same boundary-splitting rules** as OSRM's C++ extractor:

```mermaid
flowchart LR
    PBF["Raw .osm.pbf<br/>2,295,973 OSM Ways"] --> PASS1["Pass 1: Truck Filter & Node Ref Counting<br/>• Keep 14 truck-routable highway classes<br/>• Reject access/hgv/motor_vehicle=no<br/>• Reject maxweight<16t, maxheight<3.8m, maxwidth<2.5m, maxlength<12m<br/>• Count how many filtered ways reference each OSM node"]
    PASS1 --> BDRY["Identify Boundary (Split) Nodes<br/>A node splits a way iff:<br/>1. It is the first or last node of a way, OR<br/>2. ref_count > 1 (shared by >=2 filtered ways = intersection), OR<br/>3. Node has OSRM forced-split tags (barrier=*, traffic_signals, stop, give_way, level_crossing)"]
    BDRY --> PASS2["Pass 2: Slice Ways at Boundary Nodes<br/>• Write ways table (285,323 ways)<br/>• Write way_nodes table (all vertex node_ids & positions)<br/>• Write segments table (intersection-to-intersection polylines)"]
    PASS2 --> GPKG[("segments.gpkg<br/>585,821 unique physical segments")]
```

### What `segments.gpkg` Contains
1. **`ways` (`285,323` rows):** One row per truck-routable OSM way (`way_id`, `highway`, `surface`, `oneway`, `maxspeed`, dimension tags, full `LineString` geometry).
2. **`way_nodes` (`~7.36M` rows):** Every vertex `(way_id, position, node_id, lon, lat, ref_count, is_boundary)` along every filtered way.
3. **`segments` (`585,821` unique physical segments):** Every intersection-to-intersection slice `[from_position .. to_position]` of a way. Because a road segment between two intersections can have multiple intermediate curve vertices (`from_position = 4`, `to_position = 19`), storing `from_position` and `to_position` allows us to look up all 15 consecutive OSM node pairs `(n_4, n_5), (n_5, n_6), ..., (n_{18}, n_{19})` in `way_nodes` when feeding OSRM!

---

## 4. Stage 1: DEM Terrain, Hydrology & The 100m Chunk Sampling Rule (`step2_dem_waterway_features.py`)

### Nuance 1: The "Segment Averaging Trap" and Sub-100m Chunk Sampling
Suppose a road segment between two rural intersections in Arunachal Pradesh is **2,400 metres long**:
- The first 2,200 metres run along a gentle valley shelf ($4^\circ$ slope).
- The last 200 metres cross a steep $38^\circ$ concave debris chute.
- If you only take the **mean** slope of the 2,400m segment, you get $\sim 6.8^\circ$ — completely hiding the $38^\circ$ landslide hazard that will bury a truck!
- Similarly, if 150 metres of a 2 km highway dips into a river floodplain hollow while the rest is elevated, the segment's mean elevation hides the flood dip.

**How [`step2_dem_waterway_features.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step2_dem_waterway_features.py) solves this:**
Every one of the `585,821` physical segments is subdivided into **contiguous sub-chunks of length $\le 100\text{ m}$** ($N = \max(1, \lceil \text{length\_m} / 100 \rceil)$, producing **`3,182,490` sub-chunks** across the network). We sample the terrain rasters at every sub-chunk midpoint and aggregate back to the segment using **hazard-appropriate operators**:
- **Minimum (`min`)** for depressions and proximity (`tpi_500m_min`, `tpi_2km_min`, `dist_to_water_m`, `hand_proxy_m`, `min_plan_curvature`).
- **Maximum (`max`) and 90th Percentile (`p90`)** for landslide hillside steepness and flood depth (`max_slope_buffer_deg`, `p90_slope_buffer_deg`, `cross_slope_deg`).
- **Mean (`mean`)** for continuous driving grade (`avg_slope` — because a truck drives the entire length of the segment, so total climb time depends on average grade).

```mermaid
flowchart TD
    DEM["ner_merit_dem.tif (90m DEM)<br/>Elevation z(x,y)"] --> GRAD["Finite-Difference Gradients (in metres)<br/>dz/dx, dz/dy, d²z/dx², d²z/dy², d²z/dxdy"]
    GRAD --> GRIDS["Precomputed 90m Terrain Grids<br/>1. Slope: arctan(sqrt((dz/dx)² + (dz/dy)²))<br/>2. 150m Buffered Max Slope (3×3 max filter)<br/>3. SSW Monsoon Aspect: cos(aspect - 202.5°)<br/>4. Plan Curvature (concave gullies < 0)<br/>5. TPI 500m & TPI 2km (z - uniform_filter(z))<br/>6. TWI Proxy: ln(upslope_area / tan(slope))"]

    PBF["north-eastern-zone-260907.osm.pbf"] --> WATER["Extract OSM Waterways & Bridges/Tunnels<br/>• Rasterize river, stream, canal, drain, natural=water<br/>• Record bridge=* and tunnel=* way IDs"]
    WATER --> EDT["2D Euclidean Distance Transform (EDT)<br/>Returns for every 90m pixel:<br/>• dist_to_water_grid (m to nearest water pixel)<br/>• nearest_water_pixel (r, c) coordinates"]
    DEM --> HAND["Compute HAND Grid (Height Above Nearest Drainage)<br/>hand(r,c) = max(0, z(r,c) - z(nearest_water_r, nearest_water_c))"]
    EDT --> HAND

    GPKG["segments.gpkg (585,821 segments)"] --> CHUNK["Subdivide Each Segment into <=100m Chunks<br/>(3,182,490 chunk midpoints + unit tangent vectors)"]
    GRIDS --> SAMPLE["Vectorized Bilinear/Grid Sampling at Chunks<br/>+ Segment-Level Aggregation (min / max / p90 / mean)"]
    EDT --> SAMPLE
    HAND --> SAMPLE
    CHUNK --> SAMPLE
    SAMPLE --> OUT["segment_features_mega.csv (Initial 27 Columns)"]
```

### Physical Meaning of Each Stage 1 Feature

| Feature | Aggregation | Physical Meaning & Why It Matters |
| :--- | :--- | :--- |
| **`elevation_m`** | Segment mean | Mean elevation (m above sea level). Distinguishes Brahmaputra/Barak plains ($<150\text{ m}$) from Meghalaya/Arunachal mountains ($>1,500\text{ m}$). |
| **`avg_slope`** | Segment mean | Mean terrain slope ($\text{degrees}$) along the road alignment. Drives truck hill-climbing speed reduction. |
| **`tpi_500m_min`** | Worst chunk (`min`) | **Topographic Position Index (500m radius):** $z - \bar{z}_{500\text{m}}$. Negative values ($< -3\text{ m}$) mean the road sits in a local bowl/depression where rainwater pools. |
| **`tpi_2km_min`** | Worst chunk (`min`) | **Topographic Position Index (2km radius):** $z - \bar{z}_{2\text{km}}$. Captures valley-floor lowness relative to surrounding ridges. |
| **`twi_proxy`** | Worst chunk (`max`) | **Topographic Wetness Index proxy:** $\ln(A / \tan\beta)$. High on flat, convergent valley bottoms that saturate quickly during rain. |
| **`dist_to_water_m`** | Worst chunk (`min`) | Euclidean distance (m) from the closest $\le 100\text{ m}$ road chunk to the nearest OSM river, stream, canal, drain, or waterbody. |
| **`hand_proxy_m`** | Worst chunk (`min`) | **Height Above Nearest Drainage (m):** Vertical elevation difference $z_{\text{road}} - z_{\text{nearest\_river\_channel}}$. A road $200\text{ m}$ horizontally from a river is safe if it sits on a $25\text{ m}$ bluff (`HAND = 25m`), but floods immediately if `HAND = 1.5m`! |
| **`max_slope_buffer_deg`** | Worst chunk (`max`) | Maximum slope ($\text{degrees}$) within a **$\sim 150\text{ m}$ hillside buffer** (`3×3` DEM window) of any chunk. **Crucial nuance:** A road cut into a valley floor may be flat ($2^\circ$), while the adjacent cut-slope $90\text{ m}$ away is a $45^\circ$ cliff that collapses onto the road! |
| **`p90_slope_buffer_deg`** | Segment `p90` | 90th percentile buffered slope along the segment (distinguishes sustained cliff-bench roads from a single isolated rock cut). |
| **`cross_slope_deg`** | Worst chunk (`max`) | Terrain gradient **perpendicular** to the road's unit tangent vector $\hat{u} = (u_x, u_y)$: $|\frac{\partial z}{\partial x}(-u_y) + \frac{\partial z}{\partial y}(u_x)|$. High cross-slope means the road is bench-cut sideways across a steep hill face. |
| **`min_plan_curvature`** | Worst chunk (`min`) | Minimum horizontal contour curvature along the segment. Strongly negative values indicate **concave hollows / debris chutes** where hillside runoff and mudslides funnel directly across the highway. |
| **`monsoon_aspect_score`** | Segment mean | $\cos(\text{aspect} - 202.5^\circ) \in [-1, 1]$. Slopes facing **South-Southwest ($202.5^\circ$, Bay of Bengal monsoon windward side)** receive intense orographic cloudbursts in Meghalaya and southern Arunachal. |
| **`is_bridge` / `is_tunnel`** | Way tag boolean | Extracted from OSM `bridge=*` and `tunnel=*` tags (`8,668` bridges, `205` tunnels). Used for physical hazard immunity in Stages 3 & 4. |

---

## 5. Stage 2: High-Resolution Hazard Rasters (`step3_download_rasters.py`)

Coarse global maps (such as 1 km NASA GLC or binary flood polygons) fail at the road-segment scale because a 1 km pixel blurs an entire river valley together with its surrounding ridges. [`step3_download_rasters.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step3_download_rasters.py) downloads and crops two authoritative ~90m–100m datasets to the NER bounding box:

1. **Landslide Raster (`ner_ilsm_100m_probability.tif` — 100m resolution):**
   - **Source:** **Indian Landslide Susceptibility Map (ILSM)** developed by the HydroSense Lab at **IIT Delhi** (published on Zenodo).
   - **What it represents:** Continuous random-forest probability $\in [0.0, 1.0]$ trained on $>102,000$ mapped historical Indian landslides (GSI, Bhuvan, NASA) using lithology, fault distance, soil texture, forest cover, rainfall extremes, and topography.
2. **Flood Depth Rasters (`ner_glofas_rp{10,20,50,100,200,500}_depth.tif` — 90m resolution):**
   - **Source:** **Copernicus / European Commission Joint Research Centre (JRC) Global Flood Awareness System (GloFAS)** across two $10^\circ \times 10^\circ$ tiles (`ID192_N30_E80` & `ID200_N30_E90`) mosaicked and clipped to NER.
   - **What they represent:** Hydrodynamically simulated water depth (in **metres**) for 1-in-10, 20, 50, 100, 200, and 500-year riverine floods across major river basins (Brahmaputra, Barak, Subansiri, Lohit, Siang, Kopili, Teesta, etc.).

---

## 6. Stage 3: Landslide Susceptibility & Static Risk (`step4_landslide_risk.py`)

[`step4_landslide_risk.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step4_landslide_risk.py) computes each segment's intrinsic landslide vulnerability (`landslide_susceptibility`) and static router risk (`landslide_risk`).

```mermaid
flowchart TD
    ILSM["ner_ilsm_100m_probability.tif<br/>(100m IIT Delhi ILSM)"] --> MASK["High-Hazard Source Mask<br/>Pixels where ILSM >= 0.50"]
    MASK --> EDT_LS["2D Euclidean Distance Transform<br/>dist_to_high_ls_grid (metres)"]

    CHUNKS["3.18M Road Sub-Chunks (<=100m)"] --> SAMP_LS["Sample ILSM & Distance Grid at Every Chunk"]
    ILSM --> SAMP_LS
    EDT_LS --> SAMP_LS

    SAMP_LS --> AGG_LS["Segment-Level Landslide Aggregations<br/>• gsi_susceptibility = max(chunk ILSM)<br/>• dist_to_high_ls_m = min(chunk distance to ILSM>=0.50)<br/>• high_risk_chunk_count = count(chunks with ILSM>=0.40 or slope>=25°)"]

    AGG_LS --> F123["3 Physical Sub-Factors in [0, 1]<br/>• F1 (Terrain Mechanics): 0.35*S_max + 0.25*S_p90 + 0.20*S_cross + 0.12*S_curv + 0.08*S_aspect<br/>• F2 (Empirical ILSM Prior): gsi_susceptibility<br/>• F3 (Runout & Exposure Length): 0.65*exp(-dist/300m) + 0.35*min(1, high_chunks/5)"]

    F123 --> LS_SUSC["Raw Landslide Susceptibility<br/>raw = 0.45*F2 + 0.35*F1 + 0.20*F3"]
    LS_SUSC --> TUNNEL["Nuance: Tunnel Immunity<br/>If is_tunnel == True: multiply by 0.15<br/>(Underground bore immune to mid-slope debris; only portals exposed)"]
    TUNNEL --> GATE_LS["Nuance: Candidate Gating (is_landslide_candidate)<br/>True iff max_slope_buffer_deg > 10° OR gsi_susceptibility >= 0.15 OR dist_to_high_ls_m <= 500m<br/>If False (flat plains): landslide_risk = 0.0"]
```

### Key Nuances in Stage 3
1. **Why Runout Distance (`dist_to_high_ls_m`) Matters ($F_3$):**
   A highway running along the toe of a valley wall might lie on a pixel with moderate ILSM probability (`0.30`), while $120\text{ m}$ upslope the cliff has ILSM probability `0.82`. When that cliff fails, debris travels $150\text{–}300\text{ m}$ downslope onto the highway. The exponential decay $\exp(-\text{dist\_to\_high\_ls\_m} / 300\text{ m})$ captures debris runout reach.
2. **Why `high_risk_chunk_count` Matters ($F_3$):**
   A 3 km segment where **18 consecutive 100m chunks** traverse unstable cliffs has a much higher cumulative probability of being blocked by at least one slide during a storm than a segment with only 1 unstable 100m chunk.
3. **Tunnel Immunity (`0.15x`):**
   In Sikkim, Mizoram, and Arunachal, newly bored highway tunnels (`is_tunnel = True`) pass *underneath* steep unstable ridges whose surface DEM has $40^\circ$ slopes. Without tunnel immunity, the DEM would falsely classify a concrete tunnel as an extreme landslide hazard! We scale tunnel segments by `0.15` so only portal-approach exposure remains.
4. **Candidate Gating (`is_landslide_candidate` — `38.28%` of segments):**
   Flat alluvial plains in Assam (`max_slope_buffer_deg <= 10°`, `gsi_susceptibility < 0.15`, and $>500\text{ m}$ from any high-susceptibility slope) cannot experience landslides. Setting `is_landslide_candidate = False` and `landslide_risk = 0.0` on those `61.72%` of segments prevents noise and saves 62% of compute during live 24h ML landslide inference.

---

## 7. Stage 4: Flood Susceptibility & Static Risk (`step5_flood_risk.py`)

[`step5_flood_risk.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step5_flood_risk.py) computes each segment's flood vulnerability (`flood_susceptibility`) and static router risk (`flood_risk`).

```mermaid
flowchart TD
    GLOFAS["6 JRC GloFAS 90m Depth Rasters<br/>RP10, RP20, RP50, RP100, RP200, RP500"] --> SAMP_FL["Sample Max Flood Depth (m)<br/>Across Each Segment's <=100m Chunks"]
    SAMP_FL --> F2_FL["Factor 2: Multi-Return-Period Hydrodynamic Score (F2)<br/>Compare depth d against 16t Truck Wading Limit (0.60m):<br/>sev(d) = clip(d / 0.60m, 0, 1)<br/>F2 = 0.30*sev(RP10) + 0.22*sev(RP20) + 0.18*sev(RP50)<br/>   + 0.14*sev(RP100) + 0.10*sev(RP200) + 0.06*sev(RP500)"]

    STAGE1_FL["Stage 1 Hydrology Features<br/>hand_proxy_m, dist_to_water_m,<br/>tpi_500m_min, tpi_2km_min, twi_proxy"] --> F1_FL["Factor 1: Local Depression & Tributary Score (F1)<br/>• S_hand = exp(-hand_proxy_m / 6.0m)<br/>• S_dist = exp(-dist_to_water_m / 400.0m)<br/>• S_tpi  = local depression pooling score<br/>• S_twi  = saturation score<br/>F1 = 0.40*S_hand + 0.25*S_dist + 0.20*S_tpi + 0.15*S_twi"]

    F1_FL --> DOM_FL["Nuance: Dominant-Mechanism Combination<br/>raw = max(F1, F2) + 0.25 * min(F1, F2)"]
    F2_FL --> DOM_FL

    DOM_FL --> IMM_FL["Nuance: Structural & Topographic Immunity<br/>• If is_bridge == True (elevated deck/piers): multiply by 0.25<br/>• If avg_slope > 8° and RP100 < 0.1m (steep hillside runoff): multiply by 0.15"]
    IMM_FL --> GATE_FL["Nuance: Candidate Gating (is_flood_candidate)<br/>True iff RP500 > 0.05m OR (hand <= 15m & dist <= 1000m) OR (tpi_500m < -1.5m & slope < 5°)<br/>If False (high ridges): flood_risk = 0.0"]
```

### Key Nuances in Stage 4
1. **Why 0.60 Metres is the Truck Wading Threshold:**
   A standard 16-tonne Indian commercial truck (e.g., Tata Prima / Ashok Leyland 1618) has an air-intake / axle-breather / electrical clearance wading limit of **$\sim 0.60\text{ m}$ ($60\text{ cm}$)**. Above $0.60\text{ m}$ of standing or flowing water, the segment becomes untraversable (`sev(d) = clip(d / 0.60, 0, 1)`).
2. **Why Weight Return Periods (`RP10` = 30% down to `RP500` = 6%):**
   A road that floods to $0.6\text{ m}$ every **10 years (`RP10`)** is a chronic annual/biennial monsoon bottleneck; a road that only floods in a **500-year (`RP500`)** mega-catastrophe is much safer on an average monsoon day. Weighting `RP10` highest (`0.30`) and `RP500` lowest (`0.06`) creates a smooth, physically meaningful expected-annual-damage curve.
3. **Why We Use the Dominant-Mechanism Formula $\max(F_1, F_2) + 0.25\min(F_1, F_2)$:**
   - JRC GloFAS only simulates rivers with **upstream catchment area $\ge 500\text{ km}^2$**.
   - What about a road sitting $2\text{ m}$ above a flashy mountain tributary stream with a $120\text{ km}^2$ catchment? On that road, GloFAS depth is **$0.0\text{ m}$** ($F_2 = 0$), even though the stream overflows every July ($F_1 = 0.85$)!
   - Conversely, on a wide flat Brahmaputra floodplain $1.5\text{ km}$ from the main dry-season channel, $F_1$ might be moderate (`0.40`) while GloFAS `RP20` depth is **$2.8\text{ m}$** ($F_2 = 0.95$).
   - Taking $\max(F_1, F_2) + 0.25\min(F_1, F_2)$ ensures **either** a major river inundation ($F_2$) **or** a local tributary/depression flash flood ($F_1$) flags the road without diluting the other, while roads suffering from **both** receive an extra $+25\%$ compound boost.
4. **Bridge Deck Immunity (`0.25x`):**
   DEM rasters and GloFAS flood maps measure the **river surface underneath a bridge**. Because a highway bridge (`is_bridge = True`) is elevated on piers above the design flood level, we multiply bridge segments by `0.25` (retaining only a `0.25x` residual risk for bridge-approach submergence or pier scour).

---

## 8. Stage 5: Dominance-Gated `disaster_proneness` (`step7_disaster_proneness.py`)

Now that every segment has `flood_risk` ($F \in [0, 1]$) and `landslide_risk` ($L \in [0, 1]$), how do we combine them into a single static `disaster_proneness` score for the router?

### Why Both `max(F, L)` and `0.5*F + 0.5*L` Are Flawed
- **Flaw of Simple Average (`0.5*F + 0.5*L`):** In NER, most roads are **either** on a flat floodplain ($F = 0.80, L = 0.0$) **or** high on a mountain ridge ($F = 0.0, L = 0.80$). Averaging them cuts both scores in half to `0.40`!
- **Flaw of Pure Maximum (`max(F, L)`):** In river gorges (e.g., NH-13 along the Kameng River or NH-10 along the Teesta River), the road is bench-cut into a $38^\circ$ cliff **right at the river's edge**. During a cloudburst, the river undercuts the toe of the road ($F = 0.65$) **at the exact same time** that the cliff above collapses ($L = 0.75$). Pure `max(F, L)` gives `0.75` — ignoring the compound multi-hazard danger!

### The Dominance-Gated Cumulative Formula
In [`step7_disaster_proneness.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step7_disaster_proneness.py), let:
- $D = \max(\text{flood\_risk}, \text{landslide\_risk})$ (**Dominant hazard**)
- $S = \min(\text{flood\_risk}, \text{landslide\_risk})$ (**Secondary hazard**)

$$\text{disaster\_proneness} = \text{clip}\Big(D + 0.30 \cdot S \cdot \mathbb{I}(D \ge 0.25),\ 0.0,\ 1.0\Big)$$

- **Pure flood road ($F = 0.80, L = 0.0$):** $D = 0.80, S = 0.0 \implies \mathbf{0.80}$ (zero dilution!).
- **Pure landslide road ($F = 0.0, L = 0.80$):** $D = 0.80, S = 0.0 \implies \mathbf{0.80}$ (zero dilution!).
- **Compound river-gorge road ($F = 0.65, L = 0.75$):** $D = 0.75, S = 0.65 \implies 0.75 + 0.30(0.65) = \mathbf{0.945}$ (compound hazard properly elevated!).
- **Low-noise gate ($\mathbb{I}(D \ge 0.25)$):** Prevents two tiny background noises ($F = 0.12, L = 0.10$) from stacking up on safe roads.

---

## 9. Stage 6: Truck-Aware Topological `ease_of_rerouting` (`step8_ease_of_rerouting.py`)

### Why Graph Topology Matters for Disaster Routing
Imagine two road segments that both have `disaster_proneness = 0.60`:
- **Segment A** is in Guwahati's highway ring: every 300 metres there is an intersection with a primary/secondary road where a 16-tonne truck can turn off and detour around a blockage.
- **Segment B** is a single-lane mountain road in Tawang where **there are zero side-road intersections for 22 kilometres**. If a landslide blocks Segment B ahead of a truck, the truck is **trapped** in the hazard zone with nowhere to turn around or detour.

### Nuance: Excluding `track` and `service` Ways from the Truck Escape Graph
When computing how many escape branches exist at an intersection (`shared_node_segments_count`) and how far a truck must drive to reach a junction with an alternate escape route (`dist_to_uturn_m`), **not every OSM road is a valid truck escape!**
- If a National Highway passes a dirt farm `track` (`highway=track`) or a narrow residential driveway (`highway=service`), a 16-tonne, 12-metre truck **cannot** turn down that mud track to detour around a highway closure.
- Therefore, [`step8_ease_of_rerouting.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step8_ease_of_rerouting.py) builds the escape topology strictly over **mainline truck-escape highways** (`motorway`, `trunk`, `primary`, `secondary`, `tertiary`, `unclassified`, `residential`, `road`, and their `*_link` ramps), **excluding `track` and `service` ways**:

```mermaid
flowchart LR
    ALL["All 585,821 Segments"] --> FILTER["Filter to Mainline Truck-Escape Ways<br/>Exclude highway IN ('track', 'service')<br/>(431,812 mainline segments remain)"]
    FILTER --> DEG["Count Mainline Escape Degree at Every Node<br/>escape_deg(node) = number of incident mainline segments"]
    DEG --> JUNC["Identify Valid Escape Junctions<br/>Nodes with escape_deg(node) >= 3<br/>(132,377 true branching junctions)"]
    JUNC --> DIJK["Multi-Source Dijkstra Across All 585,821 Segments<br/>Propagate shortest path distance d_node(u)<br/>from all 132,377 escape junctions simultaneously"]
    DIJK --> SCORE["Compute Per-Segment Ease of Rerouting in [0, 1]<br/>• shared_node_segments_count = escape_deg(u) + escape_deg(v) - 2<br/>• dist_to_uturn_m = distance to nearest escape junction<br/>• branch_score = clip((shared_count - 1) / 4, 0, 1)<br/>• uturn_score = exp(-dist_to_uturn_m / 2000m)<br/>• ease_of_rerouting = 0.55*branch_score + 0.45*uturn_score"]
```

- **`ease_of_rerouting` $\to 1.0$:** Dense multi-way intersection network with immediate truck-passable detour branches (`dist_to_uturn_m` $\approx 0\text{ m}$, `shared_node_segments_count` $\ge 5$).
- **`ease_of_rerouting` $\to 0.0$:** Isolated dead-end spur or long mountain corridor miles away from any truck-passable branching junction.

---

## 10. Stage 7: 4-Layer Truck `base_speed` & Risk-Penalized `base_rate` (`step10` & `step9`)

### Part A: 4-Layer Physical Truck `base_speed` ([`step10_base_speed.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step10_base_speed.py))

In OpenStreetMap, the `maxspeed` tag is missing on **$>97\%$** of ways in North-East India, and the `surface` tag is missing on **$>80\%$** of ways. Furthermore, a 16-tonne truck climbing a $9^\circ$ hill switchback cannot travel at passenger-car speed.

We compute each segment's physical `base_speed` ($\text{km/h}$) using **4 multiplicative physical layers**:

$$\text{base\_speed} = \text{clip}\Big(V_{\text{highway}} \times f_{\text{surface}} \times f_{\text{slope}} \times f_{\text{curvature}},\ 5.0,\ 80.0\Big)$$

#### Layer 1: Realistic Indian NER 16t-Truck Highway Speed ($V_{\text{highway}}$)
| `highway` Tag | $V_{\text{highway}}$ ($\text{km/h}$) | `highway` Tag | $V_{\text{highway}}$ ($\text{km/h}$) |
| :--- | :---: | :--- | :---: |
| `motorway` | `65` | `tertiary` | `32` |
| `motorway_link` | `45` | `tertiary_link` | `25` |
| `trunk` | `55` | `unclassified` | `24` |
| `trunk_link` | `40` | `road` | `20` |
| `primary` | `48` | `residential` | `18` |
| `primary_link` | `35` | `service` | `15` |
| `secondary` | `40` | `track` | `12` |
| `secondary_link` | `30` | *(Capped at OSM `maxspeed` if present)* | — |

#### Layer 2: Pavement Surface Factor ($f_{\text{surface}}$)
| `surface` Tag Category | Multiplier $f_{\text{surface}}$ |
| :--- | :---: |
|Smooth paved (`asphalt`, `concrete`, `paved`, `chipseal`) | **`1.00`** |
| Rough paved (`paving_stones`, `sett`, `cobblestone`, `bricks`, `metal`, `wood`) | **`0.85`** |
| Semi-paved / compacted (`compacted`, `fine_gravel`, `pebblestone`, `laterite`) | **`0.80`** |
| Unpaved gravel (`unpaved`, `gravel`, `rock`, `stone`) | **`0.65`** |
| Poor / soft earth (`dirt`, `earth`, `ground`, `mud`, `sand`, `grass`, `clay`) | **`0.50`** |
| Missing `surface` tag (`""`) | **`1.00`** *(already reflected in $V_{\text{highway}}$ tier)* |

#### Layer 3: Continuous DEM Hill-Grade Factor ($f_{\text{slope}}$)
Computed on **every** segment from `avg_slope` ($\theta$, in degrees) derived from the 90m MERIT DEM:
- $\theta \le 2^\circ$ (flat): $f_{\text{slope}} = \mathbf{1.00}$
- $2^\circ < \theta \le 5^\circ$ (gentle grade): linear interpolation $1.00 \to \mathbf{0.85}$
- $5^\circ < \theta \le 8^\circ$ (moderate hill): linear interpolation $0.85 \to \mathbf{0.68}$
- $8^\circ < \theta \le 12^\circ$ (steep ghat climb): linear interpolation $0.68 \to \mathbf{0.50}$
- $\theta > 12^\circ$ (extreme crawler grade): linear interpolation $0.50 \to \mathbf{0.35}$ (floored at `0.35`)

#### Layer 4: Horizontal Hairpin & Tortuosity Factor ($f_{\text{curvature}}$)
From `segments.gpkg` vertex geometry, we sum the absolute deflection angles $|\Delta \psi_k|$ at every interior vertex along the segment and normalize per kilometre:
$$\kappa = \frac{\sum_k |\Delta \psi_k|}{\text{length\_km}} \quad (\text{degrees per km})$$
- $\kappa \le 30^\circ/\text{km}$ (straight / gentle highway): $f_{\text{curvature}} = \mathbf{1.00}$
- $30^\circ < \kappa \le 120^\circ/\text{km}$ (winding road): linear interpolation $1.00 \to \mathbf{0.88}$
- $120^\circ < \kappa \le 300^\circ/\text{km}$ (twisty mountain road): linear interpolation $0.88 \to \mathbf{0.72}$
- $\kappa > 300^\circ/\text{km}$ (hairpin switchbacks): linear interpolation $0.72 \to \mathbf{0.60}$ (floored at `0.60`)

---

### Part B: Risk- & Topology-Penalized `base_rate` ([`step9_base_rate.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step9_base_rate.py))

Once each segment has its true physical `base_speed` ($\text{km/h}$), `disaster_proneness` $\in [0, 1]$, and `ease_of_rerouting` $\in [0, 1]$, we compute `base_rate` ($\text{m/s}$-equivalent routing rate):

$$\text{base\_rate} = \max\left(0.1,\ \frac{\text{base\_speed}}{3.6} \times \big(1 - 0.55 \cdot \text{disaster\_proneness}\big) \times \big(1 - 0.25 \cdot (1 - \text{ease\_of\_rerouting})\big) \times \big(1 - \text{disruption\_penalty}\big)\right)$$

At baseline (no active live disruption, so `disruption_penalty = 0`):
- A completely safe, well-connected highway (`disaster_proneness = 0`, `ease_of_rerouting = 1`) has $\text{base\_rate} = \text{base\_speed} / 3.6$, so its routing `weight` equals its `duration` in seconds.
- A segment with extreme hazard (`disaster_proneness = 1.0`) and zero escape routes (`ease_of_rerouting = 0.0`) has its `base_rate` multiplied by $(1 - 0.55) \times (1 - 0.25) = 0.45 \times 0.75 = \mathbf{0.3375}$ — making its routing `weight` ($\text{length\_m} / \text{rate}$) **$\sim 3\times$ higher** than a safe road of the same speed, while keeping its `duration` (`ETA`) 100% physically accurate!

---

## 11. Stage 8: Exporting Consecutive Vertex Pairs for OSRM (`step11_generate_baseline_weights.py`)

> **Full OSRM Engine Documentation:** For a complete explanation of how OSRM's Node-Based Graph (NBG), Edge-Based Graph (`.osrm.ebg`), Lua profile (`ner_truck_profile.lua`), MLD partitioning, and live delta customization work, see **[`../router/README.md`](file:///c:/Projects/PRAVAAH/Pravah/router/README.md)**.

Once `segment_features_mega.csv` has the final `base_speed` and `base_rate` for all `585,821` physical segments, [`step11_generate_baseline_weights.py`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/scripts/step11_generate_baseline_weights.py) generates the static handoff artifact consumed by `router/` during initial deployment:

1. **Expanding Segments into Consecutive OSM Vertex Pairs:**
   - OSRM's `osrm-customize --segment-speed-file` matches **every consecutive intermediate vertex-to-vertex OSM node pair `(n_i, n_{i+1})`** along each segment's polyline geometry, not just the intersection endpoints `(from_node_id, to_node_id)`.
   - `step11_generate_baseline_weights.py` loads the ordered vertex table `way_nodes` (`way_id, position, node_id`) from `segments.gpkg` and slices `nodes[from_position : to_position + 1]` for each of the `585,821` segments in `segment_features_mega.csv`.
   - Respecting each segment's `oneway` tag (`no` $\to$ both forward `(n_i, n_{i+1})` and reverse `(n_{i+1}, n_i)`; `yes` $\to$ forward only; `-1` $\to$ reverse only), this produces **`14,110,506` unique directed pairs** in OSRM's headerless 4-column format:
     ```text
     from_osm_node_id,to_osm_node_id,base_speed,base_rate
     ```
2. **Splitting into 6 GitHub-Safe Part Files (`< 100 MB` each):**
   - A single 14.11M-row CSV is `~476 MB`, which exceeds GitHub's 100 MB file-size limit.
   - Therefore, `step11_generate_baseline_weights.py` round-robin partitions the `14,110,506` rows across **6 equal files** in [`router/data/processed/segment_weights_part1.csv`](file:///c:/Projects/PRAVAAH/Pravah/router/data/processed/segment_weights_part1.csv) … `segment_weights_part6.csv` (**`79.36 MB` each**, `~2,351,751` rows per file) so `router/` can be deployed directly from Git on EC2 without querying 14.1M rows over the network from RDS.

---

## 12. Database Architecture (`road_segments`, `segment_features`, `segment_osm_nodes`)

To keep live spatial queries (`ST_Intersects`, `pgr_dijkstra`) fast while storing all 34 physical/hydrological/geotechnical features for ML inference (`Model 1: 24h Flood Untraversability` & `Model 2: 24h Landslide Untraversability`) and all consecutive OSM vertex IDs for live OSRM customization, the PostgreSQL database is organized into three static tables (plus live `segment_state`):

1. **`road_segments` (`585,821` rows — GIS & Live Routing Table):**
   - Geometry (`geom`), topology (`source_node`, `target_node`, `oneway`), OSM metadata (`way_id`, `name`, `highway`, `surface`, `length_m`), truck clearances (`max_height_m`, `max_weight_t`, `bridge_load_rating_t`), and the 4 live OSRM routing columns:
     - `base_speed` (`NUMERIC(5,2)`)
     - `current_speed` (`NUMERIC(5,2)`)
     - `base_rate` (`NUMERIC(8,4)`)
     - `current_rate` (`NUMERIC(8,4)`)
2. **`segment_features` (`585,821` rows — Non-GIS 1:1 ML & Static Feature Table):**
   - Primary key `segment_id BIGINT REFERENCES road_segments(segment_id) ON DELETE CASCADE`.
   - Stores all 34 physical, hydrological, GloFAS flood, ILSM landslide, curvature, and topological rerouting columns (documented in [`data_inventory.md`](file:///c:/Projects/PRAVAAH/Pravah/data_analysis/data_inventory.md)).
3. **`segment_osm_nodes` (`7,664,838` rows — Ordered Per-Segment OSM Vertex Sequence):**
   - Primary key `(segment_id, seq)` with `osm_node_id BIGINT NOT NULL`.
   - Allows the backend (`server/`) and `router/pipeline/sync_disruptions.py` to join consecutive vertices (`seq` and `seq + 1`) for any disrupted or restored `segment_id` and emit all intermediate `(from_node, to_node, speed, rate)` pairs required by `osrm-customize`.

---

## 13. Directory Structure & Execution Order

```text
data_analysis/
├── README.md                              # This complete pipeline documentation
├── data_inventory.md                      # Provenance, URLs, resolutions & schemas of all rasters & tables
├── ROUTER_SPRINT_THINKING_LOG.md          # Step-by-step engineering log & statistical distributions
├── scripts/
│   ├── step0_build_segments_gpkg.py       # Stage 0: PBF -> segments.gpkg (ways, way_nodes, segments)
│   ├── step2_dem_waterway_features.py     # Stage 1: 90m MERIT DEM + OSM waterways -> <=100m chunk features
│   ├── step3_download_rasters.py          # Stage 2: Download/crop 100m IIT-D ILSM & 90m JRC GloFAS RP10..500
│   ├── step4_landslide_risk.py            # Stage 3: Landslide susceptibility, runout EDT, tunnel immunity
│   ├── step5_flood_risk.py                # Stage 4: Flood susceptibility, GloFAS wading severity, bridge immunity
│   ├── step7_disaster_proneness.py        # Stage 5: Dominance-gated cumulative disaster_proneness
│   ├── step8_ease_of_rerouting.py         # Stage 6: Truck-escape graph & multi-source Dijkstra dist_to_uturn_m
│   ├── step9_base_rate.py                 # Stage 7B: Risk- & topology-penalized base_rate
│   ├── step10_base_speed.py               # Stage 7A: 4-layer physical truck base_speed & curvature_deg_per_km
│   ├── step11_generate_baseline_weights.py# Stage 8: Generate 6-part 4-column OSRM segment_weights_part1..6.csv
│   └── legacy/                            # Deprecated way-level risk_score scripts
└── data/                                  # (Gitignored — >2 GB of rasters & derived tables)
    ├── raw_rasters/
    │   ├── dem/ner_merit_dem.tif
    │   ├── landslide/ner_ilsm_100m_probability.tif
    │   └── flood_glofas/ner_glofas_rp{10,20,50,100,200,500}_depth.tif
    └── derived/
        ├── segments.gpkg
        └── segment_features_mega.csv
```

### Reproducing the Full Pipeline from Scratch
If you ever update the underlying OSM PBF or hazard rasters, run the scripts in numerical order from the repository root:

```bash
# 0. Build segments.gpkg from the OSM PBF
python data_analysis/scripts/step0_build_segments_gpkg.py

# 1. Compute <=100m chunk DEM & waterway features
python data_analysis/scripts/step2_dem_waterway_features.py

# 2. Download & crop 100m ILSM landslide and 90m JRC GloFAS flood rasters (if not already present)
python data_analysis/scripts/step3_download_rasters.py

# 3. Compute landslide susceptibility & static risk
python data_analysis/scripts/step4_landslide_risk.py

# 4. Compute flood susceptibility & static risk
python data_analysis/scripts/step5_flood_risk.py

# 5. Compute dominance-gated disaster_proneness
python data_analysis/scripts/step7_disaster_proneness.py

# 6. Compute topological ease_of_rerouting
python data_analysis/scripts/step8_ease_of_rerouting.py

# 7. Compute 4-layer truck base_speed and recompute base_rate
python data_analysis/scripts/step10_base_speed.py

# 8. Export the 6-part 4-column OSRM baseline segment weights into router/data/processed/
python data_analysis/scripts/step11_generate_baseline_weights.py
```
