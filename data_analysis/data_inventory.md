# PRAVAH Data Inventory (`data_analysis/data/` & `router/data/`)

This document catalogs every dataset, raster, vector extract, and derived table used across the PRAVAH Router & ML Feature Engineering pipeline — including exact provenance, URLs, resolution, coordinate reference system (CRS), physical units, and downstream usage.

---

## 1. Raw Rasters (`data_analysis/data/raw_rasters/`)

### 1.1 Digital Elevation Model (DEM) — `raw_rasters/dem/`

| File | Size | Resolution | Grid Dimensions | Bounding Box (WGS84) | Units / Dtype |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`ner_merit_dem.tif`** | `281.31 MB` | `3 arc-seconds` (`0.0008333°` $\approx 90\text{ m}$) | `11,640 × 9,360` | `Lon: [88.0°E, 97.7°E]`<br>`Lat: [21.9°N, 29.7°N]` | Meters above sea level (`float32`, EPSG:4326) |

* **Source / Provenance:** **MERIT DEM** (Multi-Error-Removed Improved-Terrain DEM, Yamazaki et al., University of Tokyo, `http://hydro.iis.u-tokyo.ac.jp/~yamadai/MERIT_DEM/`).
* **Why Chosen:** Tree-height bias and stripe noise removed compared to raw SRTM — critical in densely forested North-East India river valleys (Brahmaputra/Barak) where raw SRTM canopy errors distort local depression depth (`TPI`) and height above drainage (`HAND`).
* **Features Derived From It (`step2_dem_waterway_features.py`):**
  * **Flood Terrain Features:** `elevation_m`, `tpi_500m_min`, `tpi_2km_min`, `avg_slope`, `twi_proxy`, `hand_proxy_m` (combined with OSM waterways).
  * **Landslide Terrain Features:** `max_slope_buffer_deg` (150m hillside buffer), `p90_slope_buffer_deg`, `cross_slope_deg`, `min_plan_curvature`, `monsoon_aspect_score`.
  * **Truck Speed Factor:** `avg_slope` feeds Layer C ($f_{\text{slope}}$) of `base_speed` in `step10_base_speed.py`.

---

### 1.2 Landslide Susceptibility Raster — `raw_rasters/landslide/`

| File | Size | Resolution | Grid Dimensions | Bounding Box (WGS84) | Units / Dtype |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`ner_ilsm_100m_probability.tif`** | `115.64 MB` | `0.0008983°` ($\approx 100\text{ m}$) | `10,802 × 8,686` | `Lon: [87.999°E, 97.702°E]`<br>`Lat: [21.899°N, 29.702°N]` | Landslide susceptibility probability $\in [0.0, 1.0]$ (`float32`, EPSG:4326) |

* **Source / Provenance:** **Indian Landslide Susceptibility Map (ILSM)** by HydroSense Lab, IIT Delhi (openly published on Zenodo: `https://zenodo.org/records/10085272`, file `probability.tif`).
* **How Acquired (`step3_download_rasters.py`):** Cropped directly from the national `1.5 GB` GeoTIFF (`probability.tif`) to the North-East India bounding box via BigTIFF `StripOffsets` + multipart HTTP `Range` requests (no login required).
* **Why Chosen:** `100m` native resolution (`10×` finer than the `1 km` global NASA map) and calibrated as a true probability in $[0.0, 1.0]$ trained on Geological Survey of India (GSI) landslide inventories, lithology, fault proximity, soil, and rainfall triggers.
* **Features Derived From It (`step4_landslide_risk.py`):**
  * `gsi_susceptibility` (max ILSM probability along segment)
  * `landslide_susceptibility` (90th percentile ILSM probability along segment)
  * `dist_to_high_ls_m` (Euclidean distance in meters to the nearest pixel with ILSM probability $\ge 0.50$)
  * `high_risk_chunk_count` (count of $\le 100\text{ m}$ road chunks with ILSM probability $\ge 0.50$ or hillside slope $\ge 25^\circ$)
  * `is_landslide_candidate` & `landslide_risk`

---

### 1.3 Flood Depth Return-Period Rasters — `raw_rasters/flood_glofas/`

#### A. NER-Cropped & DEM-Aligned Mosaics (`raw_rasters/flood_glofas/`)
| File | Size | Return Period | Annual Exceedance Prob. | Grid Dimensions | Units / Dtype |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`ner_glofas_rp10_depth.tif`** | `36.57 MB` | `10-year` (`RP10`) | $p = 0.10\text{ / yr}$ | `11,640 × 9,360` (`90m`) | Simulated water depth in meters (`float32`, EPSG:4326) |
| **`ner_glofas_rp20_depth.tif`** | `42.29 MB` | `20-year` (`RP20`) | $p = 0.05\text{ / yr}$ | `11,640 × 9,360` (`90m`) | Simulated water depth in meters (`float32`, EPSG:4326) |
| **`ner_glofas_rp50_depth.tif`** | `49.24 MB` | `50-year` (`RP50`) | $p = 0.02\text{ / yr}$ | `11,640 × 9,360` (`90m`) | Simulated water depth in meters (`float32`, EPSG:4326) |
| **`ner_glofas_rp100_depth.tif`** | `53.08 MB` | `100-year` (`RP100`) | $p = 0.01\text{ / yr}$ | `11,640 × 9,360` (`90m`) | Simulated water depth in meters (`float32`, EPSG:4326) |
| **`ner_glofas_rp500_depth.tif`** | `59.48 MB` | `500-year` (`RP500`) | $p = 0.002\text{ / yr}$ | `11,640 × 9,360` (`90m`) | Simulated water depth in meters (`float32`, EPSG:4326) |

#### B. Raw Source Tiles (`raw_rasters/flood_glofas/tiles/`)
* `ID192_N30_E80_RP{10,20,50,100,500}_depth.tif` (`5` files, `260.78 MB` total) — Covers `Lon: [80°E, 90°E], Lat: [20°N, 30°N]` (Western Assam, Meghalaya, Sikkim, North Bengal).
* `ID200_N30_E90_RP{10,20,50,100,500}_depth.tif` (`5` files, `132.17 MB` total) — Covers `Lon: [90°E, 100°E], Lat: [20°N, 30°N]` (Upper Assam, Arunachal Pradesh, Nagaland, Manipur, Mizoram, Tripura).
* **Source / Provenance:** **European Commission Joint Research Centre (JRC) — Copernicus Emergency Management Service (CEMS) Global River Flood Hazard Maps v2.1.2** (`https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/CEMS-GLOFAS/flood_hazard/VER2-1-2/`).
* **How Acquired (`step3_download_rasters.py`):** Downloaded directly from JRC Open Data FTP (`ID192_N30_E80` and `ID200_N30_E90`), mosaicked across the $90^\circ\text{E}$ meridian, and cropped to match `ner_merit_dem.tif` (`[88.0°E, 97.7°E] × [21.9°N, 29.7°N]`).
* **Features Derived From Them (`step5_flood_risk.py`):**
  * `glofas_rp10_depth_m`, `glofas_rp50_depth_m`, `glofas_rp100_depth_m`
  * `is_flood_candidate`, `flood_susceptibility` (critical water height threshold $H_{\text{crit}}$), and `flood_risk` (annual exceedance probability of $H_{\text{crit}}$ across `RP10..RP500` + basin pluvial pooling).

---

### 1.4 Legacy Rasters (`raw_rasters/legacy/`)

| File | Size | Provenance & Why Superseded |
| :--- | :---: | :--- |
| **`global-landslide-susceptibility-map-2-27-23.tif`** | `31.94 MB` | NASA Global Landslide Susceptibility Map (`~1 km` resolution, categorical `1..5`). Superseded in Step 3 by the `10×` finer `100m` IIT Delhi ILSM (`ner_ilsm_100m_probability.tif`). |
| **`n21_e092_1arc_v3.tif`** | `24.76 MB` | Single $1^\circ \times 1^\circ$ SRTM 1-arc-second tile (`21°N, 92°E`). Superseded by the full-NER `ner_merit_dem.tif`. |

---

## 2. Derived Vector & Tabular Datasets (`data_analysis/data/derived/`)

| File | Size | Provenance & Contents |
| :--- | :---: | :--- |
| **`segments.gpkg`** | `1,249.22 MB` | OGC GeoPackage built by `scripts/build_segments_gpkg.py` from `north-eastern-zone-260907.osm.pbf`. Contains 3 SQLite/Spatial layers:<br>• `ways` (`285,323` truck-passable OSM ways)<br>• `way_nodes` (per-vertex OSM node IDs and coordinates)<br>• `segments` (`585,821` physical intersection-to-intersection road segments with WKB `LineString` geometries, `from_node_id`, `to_node_id`, `base_speed`). |
| **`segment_features_mega.csv`** | `179.74 MB` | Master table (`585,821` rows $\times$ `48` columns) accumulated across Steps 2–10 (`step2_dem_waterway_features.py` through `step10_base_speed.py`) and bulk-synced into PostgreSQL RDS (`road_segments` + `segment_features`) by `step10_db_sync.py`. |
| **`legacy/north-eastern-zone-260907.osm.pbf`** | `104.22 MB` | Raw OpenStreetMap PBF extract for North-Eastern Zone (India) downloaded from **Geofabrik** (`https://download.geofabrik.de/asia/india/north-eastern-zone.html`). Used to extract road segments (`segments.gpkg`), OSM waterways (`33,200` river/stream/canal ways), bridges (`14,005` ways), and tunnels (`440` ways). |
| **`legacy/risk_scores.csv`** | `6.83 MB` | Way-level lookup (`285,323` ways) used by the legacy PBF tag injector (`inject_static_risk.py`). |
| **`legacy/risk_scores_debug.csv`** & **`slope_stats.json`** | `14.17 MB` | Diagnostic output from the legacy `preprocess_static_risk.py` script. |

---

## 3. Runtime OSRM Files (`router/data/`)

| File | Size | Provenance & Purpose |
| :--- | :---: | :--- |
| **`raw/ner_tagged.osm.pbf`** | `104.44 MB` | OSM PBF input consumed by `osrm-extract` alongside `router/profiles/ner_truck_profile.lua`. |
| **`processed/ner_tagged.osrm.*`** *(24 files)* | `~692 MB` | Compiled OSRM Multi-Level Dijkstra (MLD) routing graph generated by `osrm-extract`, `osrm-partition`, and `osrm-customize`, and served in shared memory by `osrm-routed`. |
| **`processed/segment_weights.csv`** | `< 1 MB` | Live headerless CSV fed to `osrm-customize --segment-speed-file` (`from_node, to_node, speed, rate`) to apply or restore segment speeds and rates in `.osrm.ebg`. |
