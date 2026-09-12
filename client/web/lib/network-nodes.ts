// The 14 named logistics nodes from the backend's live network graph
// (feature2_perfected/app/digital_twin/graph/network_builder.py).
// There's no "list nodes" REST endpoint, so these are mirrored here
// verbatim (id, name, real lat/lon, district, state) purely so the
// map and route planner have real geography to anchor markers and
// routes to. All operational numbers (severity, confidence, ETA,
// resilience, etc.) always come live from the API — never from here.

export type NetworkNode = {
  id: string;
  name: string;
  district: string;
  state: string;
  lat: number;
  lon: number;
};

export const NETWORK_NODES: NetworkNode[] = [
  { id: "NODE_GHY", name: "Guwahati Central Supply Hub", district: "Kamrup Metropolitan", state: "Assam", lat: 26.1445, lon: 91.7362 },
  { id: "NODE_SHL", name: "Shillong Civil Hospital & Emergency Hub", district: "East Khasi Hills", state: "Meghalaya", lat: 25.5788, lon: 91.8933 },
  { id: "NODE_SIL", name: "Silchar Barak Valley Logistics Hub", district: "Cachar", state: "Assam", lat: 24.8333, lon: 92.7789 },
  { id: "NODE_LUM", name: "Lumding Railway & Transit Hub", district: "Hojai", state: "Assam", lat: 25.7523, lon: 93.1706 },
  { id: "NODE_DPR", name: "Dimapur Cargo Freight Depot", district: "Dimapur", state: "Nagaland", lat: 25.9060, lon: 93.7272 },
  { id: "NODE_KHM", name: "Kohima Administrative & Medical Center", district: "Kohima", state: "Nagaland", lat: 25.6751, lon: 94.1086 },
  { id: "NODE_IMP", name: "RIMS Hospital Imphal", district: "Imphal West", state: "Manipur", lat: 24.8170, lon: 93.9368 },
  { id: "NODE_UKH", name: "Ukhrul High Altitude Settlement", district: "Ukhrul", state: "Manipur", lat: 25.1167, lon: 94.3667 },
  { id: "NODE_CHP", name: "Churachandpur Border Settlement", district: "Churachandpur", state: "Manipur", lat: 24.3333, lon: 93.6833 },
  { id: "NODE_AIZ", name: "Aizawl Hill Village Cluster", district: "Aizawl", state: "Mizoram", lat: 23.7271, lon: 92.7176 },
  { id: "NODE_AGT", name: "Agartala Border Trade & Supply Hub", district: "West Tripura", state: "Tripura", lat: 23.8315, lon: 91.2868 },
  { id: "NODE_ITA", name: "Itanagar Capital Transport Depot", district: "Papum Pare", state: "Arunachal Pradesh", lat: 27.0844, lon: 93.6053 },
  { id: "NODE_TEZ", name: "Tezpur Brahmaputra Crossing Hub", district: "Sonitpur", state: "Assam", lat: 26.6338, lon: 92.8000 },
  { id: "NODE_GTK", name: "Gangtok Emergency Response Post", district: "East Sikkim", state: "Sikkim", lat: 27.3389, lon: 88.6065 },
];

export const NER_CENTER: [number, number] = [25.3, 92.6];
