# 🌊 PRAVAH

**AI-Based Smart Logistics and Accessibility Intelligence Platform for North Eastern Region (NER)**

<p align="center">
  <em>प्रवाह — "flow." When the road fails, the supply chain shouldn't have to.</em>
</p>

**SIH 2026 · Problem Statement ID: SIH26002**  
**Theme:** Transportation & Logistics · **Category:** Software  
**Team ID: 887770 · Team Name: AARAMBH**

---

## 🧭 The Problem

Roads across NER are mapped — but not monitored in real time. A road can exist on the map and still be unusable on the ground. 70% of the region is hilly or mountainous, and monsoon landslides/floods block highways every year, delaying medicine, food, and fuel to remote areas.

> NER's challenge is no longer just connectivity — it's knowing **when, where, and how** connectivity fails.

---

## 💡 The Solution

**PRAVAH** is an AI + GIS intelligence layer that fuses weather alerts, disaster data, and *verified* field reports into live, trustworthy disruption maps — then reroutes trucks **before** they hit the blockage.

**What makes it different:**
- 🌐 Works in low-network zones (offline-first + SMS fallback)
- 🗺️ NER-specific intelligence (built on real terrain/road data, not generic maps)
- 🚨 Emergency prioritization for critical cargo (medicine, food, fuel)
- 🔮 Predictive, not reactive — forecasts landslide/flood risk before roads are physically breached

---

## 🏗️ How It Works

```mermaid
flowchart TD
    A[SACHET / IMD / CWC / NESAC / GSI / PWD] --> B[OSM + GeoSadak Road Network]
    B --> C[Base Map Module]

    D[Field Logging App — Offline/SMS] --> E[Multi-Source Alert Ingestion]
    E --> F[Conflict Resolution: Recency + Accuracy]
    E --> G[Field Reports = Verified Truth]
    F --> H[Confidence Scoring System]
    G --> H
    H --> I[Confirmed Disruptions]

    C --> J[Impact Calculator — Spatial Buffer]
    I --> J
    J --> K[Impacted Roads & Bridges Scan]
    K --> L[District Connectivity Matrix Check]
    L --> M[Multi-Modal Routing Engine]

    M --> N[Field Official App — Tasks & Alerts]
    M --> O[Logistician Portal — Assign & Track]
    M --> P[Truck Driver App — GPS Nav & Deliver]
```

---

## 🛠️ Tech Stack

| Layer | Stack |
|---|---|
| Web Dashboard | Next.js |
| Mobile Apps | React Native |
| Backend APIs | Node.js + Express |
| ML / Predictive Engine | FastAPI |
| Database | PostgreSQL + PostGIS |
| Time-Series Data | TimescaleDB |
| Routing Engine | OSRM |
| Map Data | OpenStreetMap |
| Object Storage | Cloudflare R2 |
| Infra / Hosting | AWS |

---

## 📁 Repo Layout

```
├── client/
│   ├── web/       → Command & Control Dashboard (Next.js)
│   └── mobile/    → Field Official / Logistician / Driver Apps (React Native)
├── server/        → Backend APIs (Node.js + Express, FastAPI ML service)
└── README.md
```

---

## 🚀 Getting Started

**Web**
```bash
cd client/web
npm install
npm run dev
```

**Mobile**
```bash
cd client/mobile
npm install
npx expo start
```

---

## 📈 Scalability & Sustainability

- **Geographical:** Adapts to other hilly regions (Uttarakhand, J&K, Western Ghats) by swapping local DEM/terrain data
- **Technical:** Containerized microservices, auto-scale during extreme-weather data spikes
- **Policy:** Built to plug into PM Gati Shakti, ULIP, and state disaster bodies via standard APIs
- **Impact:** Cuts fleet fuel/maintenance costs, protects perishable cargo, reduces emissions from blockage-driven detours

---

## ⚠️ Known Limitations

- Trust-scoring model needs a real-incident calibration period in the first few months
- Sentinel-1 SAR imagery has a 6–12 day revisit gap — field reports are the primary signal in between
- Offline sync requires eventual reconnectivity; true dead-zones (months of no signal) delay sync

---

## 🔮 Future Scope

- Multimodal drone integration for ultra-critical medical supplies when roads fail completely
- Satellite Direct-to-Device (NavIC) to eliminate shadow-zone dependence
- Dynamic freight diversion to rail/riverways (Brahmaputra NW-2) via National Logistics Portal
- Automated PWD work-order triggers when persistent road damage is verified

---

## 👥 Team AARAMBH
