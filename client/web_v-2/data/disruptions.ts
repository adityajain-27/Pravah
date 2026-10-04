export type DisruptionStatus =
  | "confirmed"
  | "predicted"
  | "unverified"
  | "resolved"
  | "monitoring";

export const statusStyles: Record<
  DisruptionStatus,
  { label: string; badge: string; dot: string }
> = {
  confirmed: {
    label: "Confirmed",
    badge: "bg-red-50 text-red-600 ring-1 ring-inset ring-red-100",
    dot: "bg-red-500",
  },
  predicted: {
    label: "Predicted",
    badge: "bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-100",
    dot: "bg-amber-500",
  },
  unverified: {
    label: "Unverified",
    badge: "bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-100",
    dot: "bg-amber-400",
  },
  resolved: {
    label: "Resolved",
    badge: "bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100",
    dot: "bg-emerald-500",
  },
  monitoring: {
    label: "Monitoring",
    badge: "bg-teal-50 text-teal-600 ring-1 ring-inset ring-teal-100",
    dot: "bg-teal-500",
  },
};

export type ChallengeCard = {
  id: string;
  title: string;
  location: string;
  description: string;
  image: string;
  status: DisruptionStatus;
  statusLabel: string;
  time: string;
};

export const challengeCards: ChallengeCard[] = [
  {
    id: "landslide",
    title: "Landslide",
    location: "NH-208 · Kohima",
    description: "Massive landslide blocks key section of the highway, halting traffic.",
    image: "/images/card-landslide.jpg",
    status: "confirmed",
    statusLabel: "Critical",
    time: "4 min ago",
  },
  {
    id: "flood",
    title: "Flood risk",
    location: "Dibang Valley · Arunachal Pradesh",
    description: "Rising river levels and heavy rainfall may cause flooding in low-lying areas.",
    image: "/images/card-flood.jpg",
    status: "predicted",
    statusLabel: "High risk",
    time: "12 min ago",
  },
  {
    id: "road-damage",
    title: "Road damage",
    location: "SH-24 · Manipur",
    description: "Road surface damage reported near the hill section.",
    image: "/images/card-roaddamage.jpg",
    status: "unverified",
    statusLabel: "Needs review",
    time: "23 min ago",
  },
  {
    id: "bridge",
    title: "Bridge damage",
    location: "NH-29 · Assam",
    description: "Temporary repair completed. Traffic restored (restricted).",
    image: "/images/card-bridge.jpg",
    status: "resolved",
    statusLabel: "Operational",
    time: "1 hr ago",
  },
];

export type FeedItem = {
  id: string;
  title: string;
  location: string;
  image: string;
  status: DisruptionStatus;
  time: string;
  meta: string;
  confidence: number;
};

export const feedItems: FeedItem[] = [
  {
    id: "f-landslide",
    title: "Landslide",
    location: "NH-208 · Near Kohima, Nagaland",
    image: "/images/card-landslide.jpg",
    status: "confirmed",
    time: "4 min ago",
    meta: "2 routes · 7 vehicles · 1 shipment",
    confidence: 94,
  },
  {
    id: "f-flood",
    title: "Flood risk",
    location: "Dibang Valley · Arunachal Pradesh",
    image: "/images/card-flood.jpg",
    status: "predicted",
    time: "12 min ago",
    meta: "Rainfall + river level + terrain",
    confidence: 82,
  },
  {
    id: "f-road",
    title: "Road damage",
    location: "SH-24 · Manipur",
    image: "/images/card-roaddamage.jpg",
    status: "unverified",
    time: "23 min ago",
    meta: "Field report pending",
    confidence: 68,
  },
  {
    id: "f-bridge",
    title: "Bridge damage",
    location: "NH-29 · Assam",
    image: "/images/card-bridge.jpg",
    status: "confirmed",
    time: "32 min ago",
    meta: "Partially collapsed",
    confidence: 97,
  },
  {
    id: "f-rain",
    title: "Heavy rainfall",
    location: "Region-wide forecast",
    image: "/images/feature-village.jpg",
    status: "monitoring",
    time: "1 hr ago",
    meta: "IMD · 76% chance",
    confidence: 71,
  },
];

export const filterPills = [
  { id: "all", label: "All" },
  { id: "disruptions", label: "Disruptions" },
  { id: "risk", label: "Risk zones" },
  { id: "routes", label: "Routes" },
  { id: "fleet", label: "Fleet" },
  { id: "water", label: "Water" },
  { id: "terrain", label: "Terrain" },
  { id: "districts", label: "Districts" },
] as const;

export const featureStrip = [
  {
    id: "live-disruptions",
    title: "Live disruptions",
    description: "Real-time road and hazard intelligence",
    image: "/images/feature-hairpin.jpg",
    icon: "alert",
  },
  {
    id: "predictive-risk",
    title: "Predictive risk",
    description: "AI-assisted landslide and flood risk",
    image: "/images/card-roaddamage.jpg",
    icon: "cloud",
  },
  {
    id: "smart-routing",
    title: "Smart routing",
    description: "Terrain-aware route alternatives",
    image: "/images/card-desert-poster.jpg",
    video: "/videos/card-desert-road.mp4",
    icon: "route",
  },
  {
    id: "field-intelligence",
    title: "Field intelligence",
    description: "Geo-tagged ground truth",
    image: "/images/feature-bridge-fog.jpg",
    icon: "person",
  },
  {
    id: "essential-cargo",
    title: "Essential cargo",
    description: "Medicine · food · fuel",
    image: "/images/feature-fleet.jpg",
    icon: "package",
  },
  {
    id: "offline-first",
    title: "Offline-first",
    description: "Field operations beyond reliable connectivity",
    image: "/images/feature-village.jpg",
    icon: "wifi-off",
  },
  {
    id: "fleet-awareness",
    title: "Fleet awareness",
    description: "Vehicles and convoys in motion",
    image: "/images/misc-11.jpg",
    icon: "truck",
  },
] as const;