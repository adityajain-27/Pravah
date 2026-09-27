# FRP Architecture, Design Journey & Engineering Rationale

> **Document:** Design Chronicle & Technical Rationale  
> **Service:** `ai_server/field_report_processor`  
> **Companion Document:** [`README.md`](README.md) (Operational Specification)

This document captures the evolution, internal debates, rejected alternatives, and foundational mathematical logic behind PRAVAAH's Next-Gen Field Report Processor (FRP). It explains not just *what* the code does, but *why* it was designed this way, preserving the real problems faced on the ground in the North Eastern Region (NER).

---

## Table of Contents
1. [The Reporters: Category 3, 4 & 5](#1-the-reporters-category-3-4--5)
2. [Input Modalities: Why Live Capture Was Dropped as a Hard Gate](#2-input-modalities-why-live-capture-was-dropped-as-a-hard-gate)
3. [The Speed Degradation Model: Can a Segment Have Alpha = 0?](#3-the-speed-degradation-model-can-a-segment-have-alpha--0)
4. [Reporter Trust Formulation: Why Multiplicative Thresholding Fails](#4-reporter-trust-formulation-why-multiplicative-thresholding-fails)
5. [Decentralized Verification: Peer Upvoting vs. Official Hierarchy](#5-decentralized-verification-peer-upvoting-vs-official-hierarchy)
6. [Cross-Report Corroboration: Multi-Report Merging vs. Buffer Resizing](#6-cross-report-corroboration-multi-report-merging-vs-buffer-resizing)
7. [The Problem with Type A vs. Type B Payloads](#7-the-problem-with-type-a-vs-type-b-payloads)
8. [The Local Gazetteer: Settlements, Transport Facilities & POIs](#8-the-local-gazetteer-settlements-transport-facilities--pois)
9. [To LLM or Not To LLM: Why Regex + Gazetteer Outperformed Paid APIs](#9-to-llm-or-not-to-llm-why-regex--gazetteer-outperformed-paid-apis)
10. [Database Architecture & Entity Lifecycle](#10-database-architecture--entity-lifecycle)
11. [Temporal Decay: Hours vs. Weeks](#11-temporal-decay-hours-vs-weeks)
12. [Post-Processing Cleanliness: What Lives Where](#12-post-processing-cleanliness-what-lives-where)

---

## 1. The Reporters: Category 3, 4 & 5

In our operational taxonomy, information comes from distinct tiers of actors with varying reliability, technical literacy, and motives:

### Who reports?
* **Category 3 (Government Field Officials & Engineers):**
  - **DDMA (District Disaster Management Authority) Officers**: Submit high-level official memos, executive situation reports, and casualty/evacuation notices.
  - **BRO (Border Roads Organisation) & PWD Engineers**: The ground engineers clearing roads with JCBs and bulldozers. Their assessments on structural bridge damage or rockfall volume are technically accurate.
* **Category 4 (Automated & Institutional Feeds):**
  - **SACHET (NDMA CAP Alerts)**: Authoritative, machine-generated Common Alerting Protocol alerts broadcast by regional emergency operation centers.
* **Category 5 (Commercial Truck & Freight Drivers):**
  - Truck drivers navigating single-lane mountain passes (NH-13, NH-15, NH-229). They are the first to encounter an obstruction on the ground, long before an official inspects it.

### The Problem:
How do we distinguish between an official report from a DDMA magistrate and a terse 3-word WhatsApp text from a truck driver who barely has 2G network connectivity?

### The Resolution:
We establish **Role-Based Baselines ($T_b$)** that act as structural ceilings:
* DDMA / SDMA: $T_b = 0.95$
* BRO / PWD: $T_b = 0.88$
* Commercial Drivers: $T_b = 0.60$
* General Citizens: $T_b = 0.40$

A driver can report reliably for months and reach their ceiling ($0.60$), but they can never overwrite an engineer's structural bridge clearance ($0.88$) without corroboration.

---

## 2. Input Modalities: Why Live Capture Was Dropped as a Hard Gate

### The Initial Thought:
*"Should we mandate live in-app camera capture with embedded hardware GPS? This prevents cheating, fake photos, and recycled internet pictures."*

### Why We Dropped It:
In real disaster operations, requiring live camera capture breaks down immediately:
1. **Official Workflow**: A DDMA officer sitting at the district emergency control room drafts a consolidated situational report based on radio calls from patrol teams. They attach photos sent over VHF radio or emergency field units. Mandating live in-app capture locks the DDMA out of the system.
2. **Network Blackouts**: Mountain landslides often knock out cell towers. A driver or patrol officer takes a photo at the landslide site, drives 15 km down the valley to find cell reception, and submits it. If the app rejected delayed uploads or non-live captures, that critical report would be discarded.
3. **Terrain Safety**: Expecting a driver to stand on an unstable scree slope during active rockfall to take a "live photo" creates physical danger.

### The Real Solution:
* **All modalities are accepted**:
  - Pure text (`text only`)
  - Geotagged images (`image only`)
  - Text + Images
* **Soft Trust Adjustment**:
  - We do not reject photos uploaded from the gallery. Instead, we extract EXIF metadata (GPS tag `34853`). If EXIF coordinates match the phone's submitted location within $500\text{ m}$, location confidence is boosted. If they contradict, we flag a discrepancy and lower the location quality factor ($S_{\text{loc}}$) rather than terminating the pipeline.

---

## 3. The Speed Degradation Model: Can a Segment Have Alpha = 0?

### The Question:
*"When a road is blocked, its speed coefficient becomes 0. But can we safely assign 0.0 km/h to a road segment, or does something break in OSRM?"*

### The Technical Finding:
* **The Breakage:** The Open Source Routing Machine (OSRM) graph builder and Multi-Level Dijkstra (MLD) routing algorithms calculate edge weights as `duration = length / speed`. If `speed = 0.0`, division-by-zero occurs or edge weights become infinite, which corrupts graph partition trees and causes query timeouts.
* **The Fix: Clamping to $1.0\text{ km/h}$**:
  $$v_{\text{current}} = \max\left(1.0,\ v_{\text{base}} \times \alpha\right)$$
  At $1.0\text{ km/h}$, a $10\text{ km}$ mountain road takes **10 hours** to traverse. The routing algorithm will happily take a $200\text{ km}$ detour around the valley rather than crossing that edge, achieving total routing avoidance without crashing the engine.

### Partial Road Impairment (Lanes vs. Directions):
On two-lane mountain passes, an obstruction often blocks one lane while the second lane remains open for alternating single-file traffic:
* **Full Blockage / Landslide:** $\alpha \to 0.0$ ($v = 1.0\text{ km/h}$).
* **Partial Blockage / Mud / Construction:** $\alpha \approx 0.50$ (speed halves).
* **Heavy Traffic / Monsoon Delays:** $\alpha \approx 0.70$ (speed drops by $30\%$).

---

## 4. Reporter Trust Formulation: Why Multiplicative Thresholding Fails

### The Flawed Instinct:
*"Multiply baseline trust by quality of report ($R \times Q$), and if it's below a threshold (e.g. $0.60$), drop the report."*

### Why That Fails Catastrophically:
Drivers have the lowest baseline trust ($T_b = 0.60$) and typically write short, grammatically sparse reports (*"road blocked landslide near pass"* $\implies Q \approx 0.45$).
$$0.60 \times 0.45 = 0.27 \ll 0.60$$
Multiplicative thresholding **silences truck drivers entirely**. Yet truck drivers are physically present at the incident hours before any government inspector arrives.

### The Proper Formulation:
1. **Dynamic Bayesian Trust $R(u)$:**
   $$R(u) = T_b(u) \times \left(\frac{\alpha_u}{\alpha_u + \beta_u}\right)$$
   Where $\alpha_u$ and $\beta_u$ track confirmed vs. rejected reports.
2. **Quality ($Q$) Measures Completeness, Not Authority:**
   $Q$ evaluates token density, visual clarity, and semantic agreement.
3. **Trust Scales Output, Not Ingestion:**
   Reports from unverified drivers are ingested immediately. Their lower initial weight ($W = R \times Q$) generates a light speed penalty or monitoring flag. When a second driver or official confirms it, the disruption score compounds asymptotically.

---

## 5. Decentralized Verification: Peer Upvoting vs. Official Hierarchy

### The Concept:
Instead of waiting 12 hours for a district magistrate to log into a desktop portal to "approve" a road report, we use a decentralized peer-voting loop:
* When a report is logged on a corridor, a silent notification is dispatched to other drivers and officers with active trips in that district.
* Passing drivers can tap **Upvote (+1)** (*"Yes, still blocked"*) or **Downvote (-1)** (*"Road has been cleared"*).

### The Math:
* **Voter Trust Weighting**: An upvote from a BRO engineer carries more weight than a newly registered user:
  $$\Delta = \text{vote} \times R(\text{voter})$$
* **Hyperbolic Tangent Accumulator**:
  $$\text{Cr} = \tanh\left(\sum \Delta\right) \in (-1.0,\ 1.0)$$
  - Starts at $0.0$ (neutral prior).
  - Tanh smoothly squashes large numbers of votes, preventing mob attacks from exceeding $+1.0$.

---

## 6. Cross-Report Corroboration: Multi-Report Merging vs. Buffer Resizing

### The Evolution:
* **Old Prototype:** Drew separate bounding boxes for each report. Tried to "shrink or compress" bounding boxes as more reports arrived.
* **Why Shrinking Failed in Production:** If Report 1 reports a rockfall at Kilometer 42 and Report 2 reports another slide at Kilometer 44, shrinking the buffer between them drops the actual landslides. In mountain corridors, hazards spread longitudinally along the road.

### The FRP 2.0 Merging Rule:
**Disruption geometry expands (via `ST_Union`), never contracts during an active hazard.**
When Report 2 corroborates an existing active disruption:
1. **Spatial Proximity Match:** Checks if within $5\text{ km}$ or references the same highway corridor.
2. **Geometry Union:**
   $$\text{geom}_{\text{disruption}} \leftarrow \text{ST\_Union}(\text{geom}_{\text{existing}},\ \text{geom}_{\text{new}})$$
3. **Asymptotic Evidence Score ($ES$):**
   $$ES = 1.0 - \prod_{k=1}^K (1.0 - W_k)$$
   Every corroborating report brings $ES$ closer to $1.0$, tightening the speed penalty $\alpha$ without creating duplicate disruptions in the database.
4. **Citation Credit to Prior Reporter:**
   When Report 2 confirms Report 1's claim, Report 1's author receives an immediate credibility bonus:
   $$\Delta_{\text{credit}} = 1.5 \times R_2 \times Q_2$$

---

## 7. The Problem with Type A vs. Type B Payloads

### The Problem:
* **Earlier Mistake:** Requiring the mobile client to submit different JSON structures:
  - Type A required `{"highway_ref": "NH-13", "from_landmark": "Bomdila", "to_landmark": "Tawang"}`.
  - Type B required `{"latitude": 27.26, "longitude": 92.42}`.
* **The Reality:** A driver in Arunachal Pradesh will **never** open a form, select "Linear Corridor Type A", and pick landmarks from a dropdown. They will type:
  > *"big landslide on NH13 between bomdila and tawang truck stuck"*

### The Solution:
**Uniform Ingestion with Automatic Pipeline Classification.**
The client sends identical free-text payloads. The FRP regex engine in [`multimodal.py`](app/multimodal.py) automatically parses:
1. Highway codes: `NH[- ]?(\d+[A-Z]?)` $\implies$ `NH-13`
2. Corridor pairs: `(?:between|from)\s+([A-Z][a-zA-Z\s]+?)\s+(?:and|to)\s+([A-Z][a-zA-Z\s]+)` $\implies$ `Bomdila` & `Tawang`
3. If both highway and landmarks resolve against the database gazetteer $\implies$ **Classified as Type A**.
4. Otherwise $\implies$ **Classified as Type B** (2D adaptive radial buffer).

---

## 8. The Local Gazetteer: Settlements, Transport Facilities & POIs

To make Type A work without expensive external geocoding APIs (like Google Maps or Mapbox), we built an internal PostGIS Materialized View:

```sql
CREATE MATERIALIZED VIEW gazetteer AS
    SELECT name, 'settlement'::text AS category, geom FROM settlements
    UNION ALL
    SELECT COALESCE(name, '') AS name, 'transport'::text AS category, geom FROM transport_facilities WHERE geom IS NOT NULL
    UNION ALL
    SELECT COALESCE(name, '') AS name, 'poi'::text AS category, geom FROM pois WHERE geom IS NOT NULL;

CREATE INDEX gazetteer_name_fts_idx ON gazetteer USING GIN (to_tsvector('simple', name));
CREATE INDEX gazetteer_geom_idx ON gazetteer USING GiST (geom);
```

* Contains **38,337 ground-truth locations** across Arunachal Pradesh, Assam, Meghalaya, Sikkim, Nagaland, Manipur, Mizoram, and Tripura.
* Sub-millisecond full-text matching resolves `"Bomdila"` and `"Tawang"` directly to exact EPSG:4326 coordinates inside PostgreSQL.

---

## 9. To LLM or Not To LLM: Why Regex + Gazetteer Outperformed Paid APIs

### The Consideration:
*"Should we use an LLM API (like GPT-4o or Claude) to read field reports and extract landmarks?"*

### Why We Rejected External LLM APIs:
1. **Air-Gapped & Offline Resilience**: Disaster management systems in North East India must operate when submarine internet cables or external gateways fail. Relying on an external US-hosted API endpoint introduces a single point of failure.
2. **Local NER Toponymy Failure**: Cloud LLMs frequently hallucinate or misplace North-Eastern village names (e.g., confusing *Dirang*, *Bhalukpong*, and *Sela Pass*). A local PostGIS gazetteer backed by official Survey of India settlements data has $100\%$ geographic accuracy.
3. **Latency & Cost**: An LLM API call adds $1.5 - 3.0\text{ seconds}$ per report. Our local regex + PostGIS full-text index resolves in **$4\text{ milliseconds}$** with zero API cost.
4. **Where AI IS Used**: We use a local Vision-Language Model (**Qwen2.5-VL-3B-Instruct**) strictly for what regex cannot do: inspecting photographic evidence to describe visual hazard severity and detect fake/irrelevant images.

---

## 10. Database Architecture & Entity Lifecycle

```
[Field Report] ────────► [Disruption Evidence] ────────► [Disruption]
(User observation)        (Append-only ledger)           (Physical incident on ground)
                                                               │
                                                               ▼
                                                      [Road Segment Speeds]
                                                      (Direct OSRM router feed)
```

1. **`field_reports`**: Preserves raw reporter text (`description`), visual caption (`ai_caption`), GPS accuracy, quality score ($Q$), and credibility ($Cr$).
2. **`disruption_evidence`**: Append-only audit log linking each field report or SACHET alert to its parent disruption with an evidentiary weight ($W_k$).
3. **`disruptions`**: Represents the physical event on the ground. Holds the unified `buffer_polygon`, the asymptotic `evidence_score` ($ES$), and the current `speed_alpha` ($\alpha$).
4. **`road_segments` & `segment_state`**: Stores `current_speed = GREATEST(1.0, base_speed * alpha)`.

---

## 11. Temporal Decay: Hours vs. Weeks

A traffic jam clears in 45 minutes; a collapsed bridge takes 6 months to rebuild. Applying a single linear timeout to all disruptions is wrong.

FRP implements exponential half-life recovery:
$$\alpha(t) = 1.0 - (1.0 - \alpha_0) \cdot \exp\left(-\ln(2) \cdot \frac{t - t_0}{\tau}\right)$$

### Temporal Matrix:
* **Traffic Jam**: $\tau = 45\text{ min}$, Hard Clearance $T_{\text{clear}} = 4\text{ hours}$.
* **Moderate Road Blockage**: $\tau = 6\text{ hours}$, Hard Clearance $T_{\text{clear}} = 18\text{ hours}$.
* **Severe Landslide**: $\tau = 96\text{ hours}$ (4 days), Hard Clearance $T_{\text{clear}} = 14\text{ days}$.
* **Bridge Damage**: $\tau = 720\text{ hours}$ (30 days), Hard Clearance $T_{\text{clear}} = 365\text{ days}$.

When $\alpha(t) \ge 0.99$ or elapsed time $\ge T_{\text{clear}}$, the disruption status transitions to `resolved`, and segment speeds restore to $v_{\text{base}}$.

---

## 12. Post-Processing Cleanliness: What Lives Where

* **FastAPI AI Server (`port 8001`)**:
  - Owns heavy compute: multimodal feature extraction, PostGIS corridor projection, and the bulk temporal decay sweep.
  - Hosts the master background scheduler for analysis pipelines.
* **Node.js Express Server (`port 8000`)**:
  - Owns user authentication (JWT), role-based authorization, rate limiting, and push notification fan-out (WebPush, FCM, SMS).
  - Owns standard read CRUD (`GET /api/v1/field-reports/:id`).
* **OSRM Graph Router (`port 5000`)**:
  - Consumes live speeds from `road_segments.current_speed` via `router/pipeline/sync_disruptions.py` to route heavy vehicles safely around active hazards.
