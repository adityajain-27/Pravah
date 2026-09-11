# 🌊 Pravaah

**AI-Based Smart Logistics & Accessibility Intelligence Platform for North Eastern Region**

<p align="center">
  <em>प्रवाह — "flow." Because a route is only useful if the flow behind it can be trusted.</em>
</p>

**SIH 2026 · Problem Statement ID: SIH26002**  
**Team: AARAMBH**

---

## 🧭 What is Pravaah?

Most navigation tools optimize for the shortest path. In a region where a single landslide can cut off a district, that's not enough.

Pravaah cross-verifies live field reports against satellite and weather data before trusting them — then computes the *safest* route, not just the fastest one. Zero blind spots, zero manual guesswork during a crisis.

---

## 🏗️ Architecture

> Structure below is evolving as the build progresses — this reflects the current direction, not a locked design.

```mermaid
flowchart LR
    subgraph Sources["Data Sources"]
        A[SACHET / NDMA]
        B[IMD Weather]
        C[CWC River Gauges]
        D[ISRO Sentinel-1 SAR]
    end

    subgraph Core["Pravaah Core"]
        E[Trust & Verification Engine]
        F[OSRM Routing Engine]
    end

    subgraph Client["Client Layer"]
        G[Web Dashboard — Command Hub]
        H[Mobile App — Field Reports]
    end

    Sources --> E
    H -- field reports --> E
    E --> F
    F --> G
    F --> H
```

---

## 📁 Repo Layout

```
├── client/
│   ├── web/       → Command & Control Hub (Next.js dashboard)
│   └── mobile/    → Field Officer / Driver App (Expo / React Native)
├── server/        → Backend API (Node.js + Express)
└── README.md
```

---

## 🛠️ Tech Stack

| Layer | Stack |
|---|---|
| Web Dashboard | Next.js (App Router) · TypeScript · Tailwind CSS · shadcn/ui (Mira) |
| Mobile App | Expo (React Native) · TypeScript |
| Backend | Node.js · Express.js |
| Database | Amazon RDS (PostgreSQL) · PostGIS |
| Routing Engine | OSRM |
| Data Sources | SACHET (NDMA) · IMD · CWC · ISRO Bhuvan/Sentinel-1 SAR |
| i18n | next-intl (web) · react-i18next (mobile) |
| Deployment | Cloudflare Workers (`@opennextjs/cloudflare`) |

---

##  Getting Started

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

## 👥 Team AARAMBH

*The beginning of something that flows further than a hackathon demo.*
