// Basemap styles for the Command Center map. All are free raster sources, the
// same set the mobile app offers, so officers see the same picture on both.

export type BasemapId = "auto" | "streets" | "dark" | "satellite" | "terrain";

export type Basemap = {
  id: Exclude<BasemapId, "auto">;
  label: string;
  url: string;
  attribution: string;
  maxZoom: number;
  /** Highest zoom the server really has tiles for; beyond it tiles are scaled up. */
  maxNativeZoom?: number;
  subdomains?: string;
  /** Transparent label overlays drawn above photo tiles. */
  overlays?: string[];
  /** Used to pick readable overlay colours: true = dark tiles. */
  dark: boolean;
  swatch: string;
};

// Carto basemaps need an API key. It lives here in code (same as the mobile
// app) so every deploy works with no .env setup. Client-side keys are visible
// by design; restrict this one to your domains in the Carto dashboard.
const CARTO_KEY = "cb1_43sq_1_d841ba7b288a3d5438eec4f5";

const CARTO =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

const cartoUrl = (url: string) => `${url}?key=${CARTO_KEY}`;

export const BASEMAPS: Record<Basemap["id"], Basemap> = {
  streets: {
    id: "streets",
    label: "Streets",
    url: cartoUrl("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"),
    attribution: CARTO,
    maxZoom: 19,
    subdomains: "abcd",
    dark: false,
    swatch: "linear-gradient(135deg,#e9efe9,#cfe3d6 55%,#f4f1e8)",
  },
  dark: {
    id: "dark",
    label: "Night",
    url: cartoUrl("https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png"),
    attribution: CARTO,
    maxZoom: 19,
    subdomains: "abcd",
    dark: true,
    swatch: "linear-gradient(135deg,#0b1412,#15302a 60%,#0e1c19)",
  },
  satellite: {
    id: "satellite",
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
    maxZoom: 18,
    overlays: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    ],
    dark: true,
    swatch: "linear-gradient(135deg,#2f4a2c,#5a6b3e 50%,#274139)",
  },
  terrain: {
    id: "terrain",
    label: "Terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: 'Map data &copy; OpenStreetMap contributors, SRTM | Style &copy; <a href="https://opentopomap.org">OpenTopoMap</a>',
    maxZoom: 17,
    subdomains: "abc",
    dark: false,
    swatch: "linear-gradient(135deg,#d9e6c3,#b7c99a 50%,#e9dcc0)",
  },
};

export const BASEMAP_ORDER: Basemap["id"][] = ["streets", "dark", "satellite", "terrain"];