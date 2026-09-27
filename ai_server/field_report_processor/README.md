# Field Report Processor (FRP) & Spatial Disruption Engine

> **Version:** 2.0 (Next-Gen Production Architecture)  
> **Service:** `ai_server/field_report_processor`  
> **Companion Document:** [`ARCHITECTURE_AND_DESIGN_RATIONALE.md`](ARCHITECTURE_AND_DESIGN_RATIONALE.md) (Design Journey, Thought Process & Technical Rationale)  
> **Mount Point:** FastAPI at `/frp` (`POST /frp/reports`, `POST /frp/reports/{id}/votes`)

The **Field Report Processor (FRP)** is PRAVAAH's core multimodal intelligence engine. It transforms raw, noisy field observations (driver texts, official voice/text memos, geotagged smartphone photos, highway corridor references) into mathematically rigorous, routable road network speed degradation coefficients ($\alpha$).
For the deep narrative, engineering trade-offs, and design journey, refer to the [Architecture & Design Rationale](ARCHITECTURE_AND_DESIGN_RATIONALE.md).

---

## Table of Contents
1. [Core Design Philosophy & Problem Statement](#1-core-design-philosophy--problem-statement)
2. [End-to-End Pipeline Architecture (The 10 Steps)](#2-end-to-end-pipeline-architecture-the-10-steps)
3. [Mathematical & Algorithmic Formulation](#3-mathematical--algorithmic-formulation)
   - [3.1 Dynamic Reporter Reputation $R(u)$ & Spatial Jurisdiction](#31-dynamic-reporter-reputation-ru--spatial-jurisdiction)
   - [3.2 Multimodal Quality Assessment $Q$](#32-multimodal-quality-assessment-q)
   - [3.3 Spatial Corroboration & Cross-Source Agreement $A$](#33-spatial-corroboration--cross-source-agreement-a)
   - [3.4 Dynamic Peer Voting & Credibility Accumulator $Cr$](#34-dynamic-peer-voting--credibility-accumulator-cr)
   - [3.5 Evidentiary Weight $W$ & Unified Disruption Evidence Score $ES$](#35-evidentiary-weight-w--unified-disruption-evidence-score-es)
   - [3.6 Balanced Speed Alpha $\alpha$ & Hazard Severity $D_s$](#36-balanced-speed-alpha-alpha--hazard-severity-d_s)
   - [3.7 Temporal Decay Model ($\tau$) & Hard Clearance Windows](#37-temporal-decay-model-tau--hard-clearance-windows)
4. [Uniform Ingestion & Dual Spatial Resolution: Type A vs. Type B](#4-uniform-ingestion--dual-spatial-resolution-type-a-vs-type-b)
   - [4.1 Uniform Ingestion (No Structural Metadata Hints Required)](#41-uniform-ingestion-no-structural-metadata-hints-required)
   - [4.2 Type A: Linear Highway Corridors & Gazetteer Verification](#42-type-a-linear-highway-corridors--gazetteer-verification)
   - [4.3 Type B: Adaptive 2D Metric Buffering](#43-type-b-adaptive-2d-metric-buffering)
5. [Multi-Report Merging & Deduplication (Without Paid LLMs)](#5-multi-report-merging--deduplication-without-paid-llms)
6. [Data Persistence & Database Architecture](#6-data-persistence--database-architecture)
   - [6.1 Relational Schema Overview](#61-relational-schema-overview)
   - [6.2 Field Reports Table](#62-field-reports-table)
   - [6.3 Disruptions & Disruption Evidence Ledger](#63-disruptions--disruption-evidence-ledger)
   - [6.4 Road Segments & Segment State for OSRM Router](#64-road-segments--segment-state-for-osrm-router)
7. [API Contracts & Endpoints](#7-api-contracts--endpoints)
   - [7.1 Ingest Field Report: `POST /frp/reports`](#71-ingest-field-report-post-frpreports)
   - [7.2 Submit Peer Vote: `POST /frp/reports/{report_id}/votes`](#72-submit-peer-vote-post-frpreportsreport_idvotes)
   - [7.3 Get Report & Vote Summary: `GET /frp/reports/{report_id}/votes`](#73-get-report--vote-summary-get-frpreportsreport_idvotes)
   - [7.4 Run Manual Decay Sweep: `POST /frp/decay/run`](#74-run-manual-decay-sweep-post-frpdecayrun)
8. [File Structure & Consolidated Codebase Guide](#8-file-structure--consolidated-codebase-guide)
9. [Integration with Express Backend & Router](#9-integration-with-express-backend--router)
10. [Local Development, Environment Variables & Verification](#10-local-development-environment-variables--verification)

---

## 1. Core Design Philosophy & Problem Statement

In mountainous, disaster-prone regions like Arunachal Pradesh, Sikkim, and Assam, disaster reporting is noisy, fragmented, and delayed. Standard systems fail in three major ways:
1. **Binary Drop/Acceptance**: Rejecting unverified citizen reports causes early hazard blindness, while blindly trusting unverified reports triggers false alerts.
2. **Circular Euclidean Buffers**: Drawing arbitrary 5 km circles across Himalayan terrain erroneously blocks roads across mountain ridges or river valleys while missing the winding switchbacks of the actual road below.
3. **Decoupled Incident Text**: Logging incidents as human-readable tickets without modifying the routing graph means navigation systems continue routing 20-ton supply trucks straight into active landslides.

**PRAVAAH FRP solves this through five foundational pillars:**
* **Continuous Soft Degradation**: Reports are never discarded. Every submission updates an evidence ledger with a mathematically bounded weight.
* **Zero Structural Payload Burden**: Reporters do not fill out dropdowns for `from_landmark` or `to_landmark`. Pure natural text is parsed using regex patterns and cross-verified against a 38,337-entry PostGIS settlements/POIs gazetteer.
* **Corridor-Aware Linear Slicing**: When highway corridors are mentioned (*"NH-13 between Bomdila and Tawang"*), FRP queries the road network linestring in PostGIS and clips the exact topological road segments between the landmarks.
* **Corroborative Merging**: When multiple reports or SACHET government alerts describe the same incident, they merge into a single active disruption, expanding the geometry and increasing evidentiary certainty without spawning duplicate disruptions.
* **OSRM Graph Integration**: Disruption speed degradation $\alpha$ directly updates `road_segments.current_speed`, which is fed into the Open Source Routing Machine (OSRM) engine for instant, dynamic re-routing.

---

## 2. End-to-End Pipeline Architecture (The 10 Steps)

```
                       [ Incoming Field Report ]
   (Text description, optional image, optional GPS coordinates/accuracy)
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 1: Reporter Trust R(u) & Spatial Jurisdiction Geofence      │
 │ - Compute prior reputation from role baseline T_b & beta counts. │
 │ - Check if reporting inside administrative jurisdiction polygon. │
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 2: Multimodal Understanding & Feature Extraction             │
 │ - Extract EXIF GPS coordinates from photo (if available).        │
 │ - Parse hazard type & severity keywords from text.               │
 │ - Vision-Language model (Qwen2.5-VL / CV fallback) -> caption.   │
 │ - Regex highway & landmark extraction ("NH-13", "from A to B").  │
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 2b: Database Gazetteer Verification & Geocoding             │
 │ - Look up extracted landmarks in `gazetteer` materialized view.  │
 │ - If GPS missing, fall back to resolved landmark coordinates.    │
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 3: Multimodal Quality Assessment (Q)                        │
 │ - Token density, image validity, cross-modal semantic agreement. │
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 4: Spatial Evidence Intelligence & Historical Corroboration │
 │ - Retrieve peer reports within 25 km / 72 hours.                 │
 │ - Calculate time freshness decay and directional agreement (A).  │
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 5: Dual Spatial Resolution (Type A vs Type B)               │
 │ - Type A: Linear slicing along highway linestring between pts.   │
 │ - Type B: Metric-projected (UTM 46N) adaptive radial buffer.     │
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 6: Confidence Assembly & Evidentiary Weight                 │
 │ - Assemble report confidence C = 0.30·R + 0.30·Q + 0.25·A + 0.15·P│
 │ - Compute initial report evidentiary weight W = R·Q·(1 + 0.5·Cr).│
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 7: GIS Segment Scoring & Alpha Enforcement                  │
 │ - Intersect candidate segments, assign DIRECT/SECONDARY impact.  │
 │ - Compute speed degradation alpha = max(floor, 1 - D_s^0.6·ES^0.5)│
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 8: Multi-Report Merging & Atomic DB Persistence             │
 │ - Find existing disruption via highway ref or ST_DWithin(5 km).  │
 │ - Merge geometry, credit prior reports, recompute ES.            │
 │ - Persist `field_reports`, `disruptions`, `disruption_evidence`. │
 │ - Batch-update `road_segments.current_speed` and `segment_state`.│
 └────────────────────────────────┬─────────────────────────────────┘
                                  │
                                  ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │ Step 9: Asynchronous Alert Dispatch & Push Fan-Out               │
 │ - Insert into `alerts` table for new disruptions or escalations. │
 │ - Background push notifications to nearby peers for verification.│
 └──────────────────────────────────────────────────────────────────┘
```

---

## 3. Mathematical & Algorithmic Formulation

### 3.1 Dynamic Reporter Reputation $R(u)$ & Spatial Jurisdiction

Reporter trust is dynamic and Bayesian. It models both the institutional authority of the user's role and their historical reporting accuracy.

$$R(u) = T_b(u) \times \left(\frac{\alpha_u}{\alpha_u + \beta_u}\right)$$

* **Role Baseline Trust $T_b(u)$:**
  | Role Identifier | Institutional Representation | Baseline $T_b$ |
  |---|---|---|
  | `state_officer` | State Disaster Management Authority (SDMA / DDMA) | 0.95 |
  | `district_officer` | District Magistrate / Emergency Ops Center | 0.92 |
  | `pwd_engineer` / `nhai_officer` | Public Works Dept / Border Roads Org (BRO) | 0.88 |
  | `logistician` | Humanitarian / Critical Fleet Depot Manager | 0.85 |
  | `automated` | Direct IoT Sensor / SACHET CAP Feed | 0.85 |
  | `driver` | Commercial Heavy Freight / Truck Driver | 0.60 |
  | `citizen` | Verified Civilian / Commuter | 0.40 |
  | `unknown` | Anonymous submission | 0.40 |

* **Bayesian Accuracy $\mu = \frac{\alpha_u}{\alpha_u + \beta_u}$:**
  Stored in `users.reliability_alpha` and `users.reliability_beta`. When an official confirms a report, $\alpha_u \leftarrow \alpha_u + 1$. When rejected as false, $\beta_u \leftarrow \beta_u + 1$.
* **Bounds:**
  $$0.05 \le R(u) \le T_b(u)$$
  *(No reporter is permanently muted, but a driver cannot exceed an engineer's structural ceiling).*
* **Spatial Jurisdiction Enforcement:**
  If an official reporter has an assigned district polygon in `users.jurisdiction_geom` and submits a report **outside** their official boundary:
  $$R(u) \leftarrow \min(R(u),\ 0.50)$$
  *(Authority is geographically bound; outside their zone, an official is treated as a general observer).*

---

### 3.2 Multimodal Quality Assessment $Q$

$Q \in [0.0, 1.0]$ measures the intrinsic information content and internal consistency of the submitted payload:

$$Q = 0.20 \cdot S_{\text{payload}} + 0.20 \cdot S_{\text{text}} + 0.20 \cdot S_{\text{image}} + 0.15 \cdot S_{\text{loc}} + 0.15 \cdot S_{\text{consistency}} + 0.10 \cdot S_{\text{class}}$$

1. **Payload Structure ($S_{\text{payload}} = 0.20$):** Valid base schema.
2. **Text Information Density ($S_{\text{text}}$):**
   $$S_{\text{text}} = \min\left(1.0,\ 0.45 + \frac{\min(\text{word\_count}, 30)}{55}\right)$$
3. **Visual Quality ($S_{\text{image}}$):** High for sharp, hazard-specific imagery; down-weighted to $0.20$ if classified as generic background (`OTHER`).
4. **Location Trust ($S_{\text{loc}}$):**
   $$S_{\text{loc}} = S_{\text{base\_loc}} \times (0.70 + 0.30 \cdot R(u))$$
   Penalized to $0.25$ if photo EXIF GPS differs from phone GPS by $> 500\text{ m}$.
5. **Cross-Modal Consistency ($S_{\text{consistency}}$):**
   * $1.00$ if text keywords and vision model agree on the incident (e.g., both identify `LANDSLIDE`).
   * $0.20$ if they directly contradict (e.g., text states `FLOOD`, vision classifies `LANDSLIDE`).
   * $0.50$ if only one modality was provided.

---

### 3.3 Spatial Corroboration & Cross-Source Agreement $A$

FRP inspects the physical surrounding space by querying:
1. `field_reports` within radius $R_{\text{hist}} = 25\text{ km}$ and time window $T_{\text{window}} = 72\text{ hours}$.
2. Active government alerts (`sachet_alerts`) intersecting the incident zone.

#### Freshness Exponential Decay
Historical reports contribute with a half-life of $\tau_{\text{fresh}} = 12\text{ hours}$:
$$f(\Delta t) = \exp\left(-\ln(2) \cdot \frac{\Delta t}{12.0}\right)$$

#### Pairwise Corroboration Score $A_i$
$$A_i = (0.40 \text{ if compatible}) + (0.08 \text{ if } |\Delta \text{sev}| \le 1) + 0.22 \cdot f(\Delta t) + 0.20 \cdot \max\left(0, 1 - \frac{d_i}{25000}\right) + 0.10 \cdot \text{conf}_i$$

* **Cold-Start Guarantee:** If no nearby historical reports exist, $A = 0.0$ (a fresh, isolated report is never penalized with negative agreement; it simply relies on its $R$ and $Q$).

---

### 3.4 Dynamic Peer Voting & Credibility Accumulator $Cr$

When drivers or patrol officers encounter a reported hazard, they can upvote ($+1$) or downvote ($-1$). 

#### Voter Trust Weighting & Hyperbolic Tangent Accumulator
Votes are not raw democracy; they are weighted by the voter's own reputation $R(v)$:
$$\Delta = \text{vote} \times R(v)$$
$$\text{Acc}_{\text{new}} = \text{Acc}_{\text{prev}} + \Delta$$
$$\text{Cr} = \tanh(\text{Acc}_{\text{new}}) \in (-1.0, 1.0)$$

* **$Cr \to +1.0$:** Strongly corroborated by trusted peers.
* **$Cr = 0.0$:** Brand new report (no peer reviews yet).
* **$Cr \to -1.0$:** Debunked as clear/fake by passing drivers.

#### Voting Validity Window
Peer voting is only accepted while the physical incident is active:
$$T_{\text{vote\_window}} = \min(T_{\text{clear}},\ 2 \times \tau_{\text{half\_life}})$$
Once a disruption decays or is marked resolved, the voting window automatically closes.

---

### 3.5 Evidentiary Weight $W$ & Unified Disruption Evidence Score $ES$

#### Evidentiary Weight of a Single Report $W$
$$W = \text{clamp}\left((R \times Q) \times (1.0 + 0.5 \cdot Cr),\ 0.0,\ 1.0\right)$$
* At submission ($Cr = 0$): $W = R \times Q$.
* If confirmed ($Cr \to +1$): $W$ scales up by up to $+50\%$.
* If debunked ($Cr \to -1$): $W \to 0.0$ (effectively removing its evidentiary impact).

#### Asymptotic Disruption Evidence Score ($ES$)
An active disruption accumulates multiple pieces of evidence $k \in \{1, \dots, K\}$ (multiple field reports, SACHET CAP warnings, weather alerts). Evidence combines asymptotically so it never exceeds $1.0$:

$$ES = 1.0 - \prod_{k=1}^K (1.0 - W_k)$$

* $1$ report with $W_1 = 0.60 \implies ES = 0.60$.
* Corroborating second report with $W_2 = 0.50 \implies ES = 1 - (1 - 0.6)(1 - 0.5) = 0.80$.
* Third report with $W_3 = 0.40 \implies ES = 1 - (0.20 \times 0.6) = 0.88$.

---

### 3.6 Balanced Speed Alpha $\alpha$ & Hazard Severity $D_s$

The routing graph multiplier $\alpha \in [0.0, 1.0]$ scales a road's traversal speed:
$$v_{\text{current}} = \alpha \times v_{\text{base}}$$

Neither hazard severity ($D_s$) nor evidentiary proof ($ES$) is allowed to independently dominate:
$$\alpha = \max\left(\alpha_{\text{floor}},\ 1.0 - \left(D_s^{0.6} \times ES^{0.5}\right)\right)$$

#### Hazard Severity Table $D_s$ (Heavy Commercial Truck Profile)
| Incident Class | Critical | High | Moderate | Low |
|---|---|---|---|---|
| **ROAD_BLOCKAGE** | 1.00 | 1.00 | 0.80 | 0.30 |
| **LANDSLIDE** | 1.00 | 1.00 | 0.70 | 0.25 |
| **FLOOD** | 1.00 | 1.00 | 0.60 | 0.20 |
| **BRIDGE_DAMAGE** | 1.00 | 1.00 | 0.85 | 0.30 |
| **ROAD_DAMAGE** | 0.90 | 0.70 | 0.40 | 0.15 |
| **TRAFFIC_DISRUPTION** | 0.60 | 0.60 | 0.30 | 0.10 |
| **OTHER** | 0.20 | 0.20 | 0.20 | 0.20 |

#### Hard Closure Floors $\alpha_{\text{floor}}$
Catastrophic physical destruction blocks roads unconditionally for heavy trucks:
$$\alpha_{\text{floor}} = 0.0 \quad \text{for } \{\text{ROAD\_BLOCKAGE, LANDSLIDE, FLOOD, BRIDGE\_DAMAGE}\} \times \{\text{CRITICAL, HIGH}\}$$

#### OSRM Safe Speed Clamping
OSRM rejects speeds of $0.0\text{ km/h}$. Impassable links are clamped to $1.0\text{ km/h}$:
$$v_{\text{osrm}} = \max(1.0,\ v_{\text{base}} \times \alpha)$$
*(At $1.0\text{ km/h}$, edge cost becomes enormous, forcing OSRM Dijkstra to detour trucks around the link).*

---

### 3.7 Temporal Decay Model ($\tau$) & Hard Clearance Windows

Disruptions naturally clear over time as debris is cleared or floodwaters recede:

$$\alpha(t) = 1.0 - (1.0 - \alpha_0) \cdot \exp\left(-\ln(2) \cdot \frac{t - t_0}{\tau}\right)$$

#### Decay Parameters by Incident Type
| Incident & Severity | Half-Life $\tau$ | Clearance Window $T_{\text{clear}}$ |
|---|---|---|
| `TRAFFIC_DISRUPTION` | 45 minutes | 4 hours |
| `ROAD_BLOCKAGE` (Moderate) | 6 hours | 18 hours |
| `ROAD_BLOCKAGE` (Critical / High) | 18 hours | 72 hours (3 days) |
| `LANDSLIDE` (Moderate) | 24 hours | 72 hours (3 days) |
| `LANDSLIDE` (Critical / High) | 96 hours (4 days) | 336 hours (14 days) |
| `FLOOD` (Critical / High) | 48 hours | 504 hours (21 days) |
| `BRIDGE_DAMAGE` (Critical / High) | 720 hours (30 days) | 8,760 hours (365 days) |

* **Recovery:** When $\alpha(t) \ge 0.99$ or elapsed time $\ge T_{\text{clear}}$, the disruption status is automatically updated to `resolved`, and segment speeds restore to $v_{\text{base}}$.

---

## 4. Uniform Ingestion & Dual Spatial Resolution: Type A vs. Type B

### 4.1 Uniform Ingestion (No Structural Metadata Hints Required)
Earlier prototypes required distinct client schemas (`from_landmark`, `to_landmark` metadata). **FRP 2.0 unifies ingestion.** The mobile app/driver simply submits a free-text string and an optional photograph:

```json
{
  "report_id": "90e6bf2e-0683-4a11-b0db-fcbbdeea46f4",
  "text": "Massive rockfall blocking NH-13 between Bomdila and Tawang after heavy rain.",
  "latitude": 27.350,
  "longitude": 92.200
}
```

The NLP extractor in [multimodal.py](file:///c:/Projects/PRAVAAH/Pravah/ai_server/field_report_processor/app/multimodal.py) automatically identifies:
* Highway Reference: `NH-13`
* Pattern match: `between <Landmark A> and <Landmark B>` or `from <A> to <B>` or `near <A>`

---

### 4.2 Type A: Linear Highway Corridors & Gazetteer Verification

When a highway and named points are extracted:
1. **Gazetteer Verification**: Extracted landmark names are checked against the PostGIS `gazetteer` materialized view (`settlements`, `transport_facilities`, `pois`).
   ```sql
   SELECT ST_Y(geom) as lat, ST_X(geom) as lon
   FROM gazetteer
   WHERE to_tsvector('simple', name) @@ plainto_tsquery('simple', :name)
   LIMIT 1;
   ```
2. **Topological Linear Referencing**: PostGIS projects the coordinates onto the actual highway linestring:
   ```sql
   WITH hw AS (
       SELECT ST_LineMerge(ST_Collect(geom)) AS geom
       FROM road_segments
       WHERE ref = :highway_ref
   )
   SELECT s.segment_id, s.name, s.base_speed
   FROM road_segments s, hw
   WHERE s.ref = :highway_ref
     AND ST_DWithin(s.geom, ST_LineSubstring(
         hw.geom,
         LEAST(ST_LineLocatePoint(hw.geom, :pt_a), ST_LineLocatePoint(hw.geom, :pt_b)),
         GREATEST(ST_LineLocatePoint(hw.geom, :pt_a), ST_LineLocatePoint(hw.geom, :pt_b))
     ), 50.0);
   ```
* **Advantage:** Precisely clips the 18 segments along NH-13 between Bomdila and Tawang without buffering irrelevant side tracks or mountain valleys.

---

### 4.3 Type B: Adaptive 2D Metric Buffering

When no linear corridor is detected, FRP falls back to 2D adaptive metric buffering:
1. Coordinates are projected into a metric planar coordinate system (**EPSG:32646 - UTM Zone 46N**).
2. Base radius depends on the hazard:
   * Landslide: $500\text{ m}$
   * Flood: $1,500\text{ m}$
   * Road Blockage: $200\text{ m}$
3. Buffer radius expands with GPS uncertainty ($\sigma_{\text{gps}}$) and cluster spread, and contracts when confirmed by high agreement ($A$):
   $$R_{\text{final}} = R_{\text{base}} \times (1.0 + 0.5 \cdot (1 - A)) + \sigma_{\text{gps}}$$
4. Reprojected to EPSG:4326 to intersect road segments via `ST_Intersects`.

---

## 5. Multi-Report Merging & Deduplication (Without Paid LLMs)

A physical incident on the ground must map to **exactly one** active disruption in the database. When a new report arrives:

1. **Spatial Proximity Match:**
   FRP executes [find_matching_disruption](file:///c:/Projects/PRAVAAH/Pravah/ai_server/field_report_processor/app/db.py#L800):
   * **Corridor Match:** If the report references the same highway (`highway_ref = 'NH-13'`) and falls within $5\text{ km}$ of an active disruption corridor.
   * **Radial Match:** If coordinates fall within $5\text{ km}$ (`ST_DWithin`) of an active disruption polygon.
2. **If Matching Disruption Found:**
   * **Geometry Union:** Expands `buffer_polygon = ST_Union(buffer_polygon, new_polygon)`. Geometry expands, never contracts.
   * **Segment Union:** Combines `affected_segment_ids` with newly affected road segments.
   * **Ledger Insertion:** Appends a new evidence entry to `disruption_evidence`.
   * **Corroboration Credit:** Credits prior reporters who initially reported this incident, bumping their credibility accumulator:
     $$\Delta_{\text{credit}} = 1.5 \times R_{\text{new}} \times Q_{\text{new}}$$
   * **Recompute $ES$ & $\alpha$:** Re-evaluates total evidence score $ES$ and recalculates $\alpha$.
3. **If No Match Found:**
   * Inserts a new row in `disruptions` with status `active`.
   * Appends initial evidence row to `disruption_evidence`.

---

## 6. Data Persistence & Database Architecture

### 6.1 Relational Schema Overview

```
 ┌──────────────────────┐         ┌────────────────────────┐
 │     field_reports    │         │       disruptions      │
 ├──────────────────────┤         ├────────────────────────┤
 │ report_id            │         │ disruption_id          │
 │ client_report_id     │         │ type                   │
 │ description          │         │ severity               │
 │ ai_caption           │         │ status                 │
 │ highway_ref          │         │ evidence_score         │
 │ quality_score        │         │ speed_alpha            │
 │ credibility_score    │         │ decay_time_hrs         │
 │ confidence_score     │         │ buffer_polygon         │
 │ geom                 │         │ affected_segment_ids   │
 └──────────┬───────────┘         └───────────┬────────────┘
            │                                 │
            │          ┌──────────────────────┘
            ▼          ▼
 ┌────────────────────────────────────────┐
 │           disruption_evidence          │
 ├────────────────────────────────────────┤
 │ evidence_id                            │
 │ disruption_id  ───► disruptions        │
 │ source_report_id ─► field_reports      │
 │ source_type    ('field_report', etc)   │
 │ weight                                 │
 │ supports                               │
 │ captured_at                            │
 └────────────────────────────────────────┘
```

### 6.2 Key Tables

#### `field_reports`
* Stores both original user input and machine-extracted metadata:
  * `description`: Raw text provided by the submitter.
  * `ai_caption`: Natural language summary generated by Qwen2.5-VL / CV.
  * `highway_ref`, `landmark_a`, `landmark_b`: Extracted corridor tokens.
  * `quality_score`: Multimodal completeness $Q$.
  * `credibility_score`: Peer-vote credibility $Cr \in [-1, 1]$.
  * `confidence_score`: Overall assembled confidence $C \in [0, 1]$.

#### `disruptions`
* Represents the ground-truth physical disruption:
  * `evidence_score`: Aggregate asymptotic certainty $ES$.
  * `speed_alpha`: Balanced speed coefficient $\alpha$.
  * `decay_time_hrs`: Total clearance time window $T_{\text{clear}}$.
  * `started_at`: Original inception timestamp (strictly preserved for decay calculation).
  * `buffer_polygon`: PostGIS geometry enclosing all corroborated reports.

#### `road_segments` & `segment_state`
* `road_segments.current_speed`: Numerical speed in km/h queried by the OSRM custom Lua profile.
* `segment_state.status`: High-level operational classification (`open`, `soft_avoid`, `heavy_avoid`, `impassable`).

---

## 7. API Contracts & Endpoints

### 7.1 Ingest Field Report
* **Path:** `POST /frp/reports`
* **Request:**
  ```json
  {
    "report_id": "c1f7b7e8-46db-4c4f-9e6b-67455dbd7122",
    "text": "Major landslide blocking NH-13 between Bomdila and Tawang",
    "image_url": "https://storage.pravah.org/uploads/incident_12.jpg",
    "latitude": 27.264,
    "longitude": 92.420,
    "gps_accuracy_meters": 12.5,
    "metadata": {
      "reporter_id": "550e8400-e29b-41d4-a716-446655440000"
    }
  }
  ```
* **Response (Excerpt):**
  ```json
  {
    "report_id": "c1f7b7e8-46db-4c4f-9e6b-67455dbd7122",
    "corridor_type": "TYPE_A",
    "disruption_id": 482,
    "is_new_disruption": true,
    "confidence_score": 0.684,
    "confidence_breakdown": {
      "reporter_trust": 0.60,
      "report_quality": 0.72,
      "agreement_score": 0.85,
      "upvote_proportion": 0.50
    },
    "gis_impact": {
      "segments": [
        {
          "segment_id": 539561,
          "impact_type": "DIRECT",
          "alpha": 0.0,
          "decay_half_life_hrs": 96.0
        }
      ]
    }
  }
  ```

### 7.2 Submit Peer Vote
* **Path:** `POST /frp/reports/{report_id}/votes`
* **Request:**
  ```json
  {
    "voter_id": "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
    "vote": 1,
    "comment": "Confirmed completely impassable by patrol truck"
  }
  ```
* **Response:**
  ```json
  {
    "credibility_score": 0.5482,
    "evidentiary_weight": 0.6380,
    "upvotes": 4,
    "downvotes": 0,
    "disruption_updated": true
  }
  ```

---

## 8. File Structure & Consolidated Codebase Guide

The FRP service is organized into a modular structure under `ai_server/field_report_processor/`:

```
ai_server/field_report_processor/
├── main.py                     # FastAPI application lifespan & ASGI setup
├── route.py                    # API route definitions (/reports, /votes, /decay)
├── DockerFile                  # Production container definition
├── requirements.txt            # Core service dependencies
├── README.md                   # This specification & technical documentation
└── app/
    ├── config.py               # Radii, decay parameters, and CRS constants
    ├── db.py                   # Async SQLAlchemy raw SQL queries & PostGIS calls
    ├── pipeline.py             # 10-step master pipeline orchestrator
    ├── multimodal.py           # NLP parsing, Qwen2.5-VL provider & quality evaluation
    ├── spatial_evidence.py     # 25 km historical retrieval, agreement & DBSCAN
    ├── impact_zone.py          # Dual-resolution (Type A corridor & Type B buffering)
    ├── segment_scoring.py      # GIS network propagation & road segment classification
    ├── disruption_merging.py   # Multi-report matching, deduplication & geometry union
    ├── trust/
    │   ├── reporter_trust.py   # Dynamic reputation R(u) & beta calculation
    │   └── confidence_assembly.py # Unified formula C = 0.3R + 0.3Q + 0.25A + 0.15P
    ├── speed_alpha/
    │   ├── disruption_severity.py # Severity scores (D_s) and hard closure floors
    │   └── decay.py            # Exponential recovery model alpha(t)
    └── votes/
        └── processor.py        # Peer vote ingestion, voting window & tanh accumulator
```

---

## 9. Integration with Express Backend & Router

The Express.js backend (`server/`) and FRP cooperate through a clean split:
1. **Submission Flow:**
   * Mobile client calls Express `POST /api/v1/field-reports`.
   * Express writes base record via [field-report.repository.js](file:///c:/Projects/PRAVAAH/Pravah/server/src/modules/field-reports/field-report.repository.js).
   * Express client calls FRP `POST /frp/reports`.
   * FRP runs multimodal analysis, updates road network speeds, and persists confidence scores.
2. **Router Speed Sync:**
   * `road_segments.current_speed` holds the live network speed.
   * `router/pipeline/sync_disruptions.py` exports these speeds to OSRM speed override files for live vehicle routing.

---

## 10. Local Development, Environment Variables & Verification

### 10.1 Environment Variables
Create `.env` inside `ai_server/field_report_processor/.env`:
```ini
DATABASE_URL=postgresql+asyncpg://postgres:password@127.0.0.1:5432/pravah
PORT=8001
QWEN_VL_MODEL_ID=Qwen/Qwen2.5-VL-3B-Instruct
```

### 10.2 Starting the Service
```powershell
# From Pravah/ai_server:
uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

### 10.3 Running the Verification Suite
To verify the entire pipeline end-to-end against a live database:
```powershell
python scratch/test_multi_report_pipeline.py
```
This test:
1. Submits Report 1 on NH-13 (Bomdila to Tawang).
2. Verifies gazetteer resolution and Type A corridor classification.
3. Submits Report 2 corroborating the incident.
4. Confirms multi-report merging, geometry union, and evidence score accumulation.
