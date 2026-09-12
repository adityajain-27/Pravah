/**
 * NER (North Eastern Region) map constants.
 *
 * Covers all 8 NE states:
 * Assam, Meghalaya, Manipur, Mizoram, Tripura, Nagaland, Arunachal Pradesh, Sikkim
 */

// Center of the NER — roughly between Assam and Meghalaya
export const NER_CENTER = {
  latitude: 25.5,
  longitude: 93.0,
  latitudeDelta: 6.0,
  longitudeDelta: 6.0,
};

// MapLibre format: [longitude, latitude]
export const NER_CENTER_LNG_LAT: [number, number] = [93.0, 25.5];

// MapLibre bounds format: [minLng, minLat, maxLng, maxLat]
export const NER_BOUNDS_LNG_LAT: [number, number, number, number] = [88.0, 21.5, 97.5, 29.5];

// Bounding box to restrict map panning to NER only
export const NER_BOUNDS = {
  northEast: { latitude: 29.5, longitude: 97.5 },
  southWest: { latitude: 21.5, longitude: 88.0 },
};

// MapLibre vector style - Free, OpenStreetMap-based, high performance
export const MAPLIBRE_STYLE_URL = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
export const MAPLIBRE_FALLBACK_STYLE = 'https://demotiles.maplibre.org/style.json';

// OSM tile URL — free, no API key needed
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// Key NER locations — real coordinates for destinations, depots, hubs
export const NER_LOCATIONS = [
  {
    name: 'Guwahati',
    state: 'Assam',
    lat: 26.1445,
    lng: 91.7362,
    type: 'hub',
  },
  {
    name: 'Shillong',
    state: 'Meghalaya',
    lat: 25.5788,
    lng: 91.8933,
    type: 'hub',
  },
  {
    name: 'Silchar',
    state: 'Assam',
    lat: 24.8333,
    lng: 92.7789,
    type: 'depot',
  },
  {
    name: 'Agartala',
    state: 'Tripura',
    lat: 23.8315,
    lng: 91.2868,
    type: 'hub',
  },
  {
    name: 'Imphal',
    state: 'Manipur',
    lat: 24.817,
    lng: 93.9368,
    type: 'hub',
  },
  {
    name: 'Kohima',
    state: 'Nagaland',
    lat: 25.6751,
    lng: 94.1086,
    type: 'hub',
  },
  {
    name: 'Aizawl',
    state: 'Mizoram',
    lat: 23.7271,
    lng: 92.7176,
    type: 'hub',
  },
  {
    name: 'Itanagar',
    state: 'Arunachal Pradesh',
    lat: 27.0844,
    lng: 93.6053,
    type: 'hub',
  },
  {
    name: 'Gangtok',
    state: 'Sikkim',
    lat: 27.3389,
    lng: 88.6065,
    type: 'hub',
  },
  {
    name: 'Dibrugarh',
    state: 'Assam',
    lat: 27.4728,
    lng: 94.9120,
    type: 'depot',
  },
  {
    name: 'Tezpur',
    state: 'Assam',
    lat: 26.6338,
    lng: 92.8006,
    type: 'depot',
  },
  {
    name: 'Lumding',
    state: 'Assam',
    lat: 25.7487,
    lng: 93.1719,
    type: 'depot',
  },
  {
    name: 'Jiribam',
    state: 'Manipur',
    lat: 24.7952,
    lng: 93.1219,
    type: 'hub',
  },
  {
    name: 'Jowai',
    state: 'Meghalaya',
    lat: 25.4517,
    lng: 92.2031,
    type: 'transit',
  },
  {
    name: 'Haflong',
    state: 'Assam',
    lat: 25.1700,
    lng: 93.0134,
    type: 'transit',
  },
  {
    name: 'Nagaon',
    state: 'Assam',
    lat: 26.3506,
    lng: 92.6840,
    type: 'depot',
  },
];

// Severity colors used across the app
export const SEVERITY_COLORS = {
  critical: '#EF4444',
  high: '#F59E0B',
  moderate: '#3B82F6',
  low: '#22C55E',
  unknown: '#9CA3AF',
};

// Risk label colors for route risk summary
export const RISK_COLORS = {
  HIGH: '#EF4444',
  MEDIUM: '#F59E0B',
  LOW: '#22C55E',
  UNKNOWN: '#9CA3AF',
};
