"use client";

// Live weather for the Command Center map. Two public, key-less services,
// the same two the Flutter app already uses (so both clients agree):
//   - Open-Meteo     current conditions + next-24h rainfall, per point
//   - RainViewer     radar tile frames (past + short nowcast)
// The POINTS we ask about are never hardcoded: the map passes in district HQs
// that the PRAVAH backend returns from /situational-awareness/accessibility.

export type WeatherPoint = { id: string | number; lat: number; lon: number };

export type WeatherKind = "clear" | "cloud" | "fog" | "drizzle" | "rain" | "storm" | "snow";

export type WeatherNow = {
  id: string | number;
  lat: number;
  lon: number;
  tempC: number;
  /** mm over the last hour (Open-Meteo "precipitation"). */
  rainMm: number;
  /** Sum of the next 24 hourly values, mm. */
  rain24Mm: number;
  code: number;
  kind: WeatherKind;
  label: string;
  windKmh: number;
  gustKmh: number;
  windDir: number;
  isDay: boolean;
  time: string;
};

/** WMO weather interpretation codes -> something a map chip can show. */
export function describeWmo(code: number): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: "clear", label: "Clear" };
  if (code <= 2) return { kind: "cloud", label: "Partly cloudy" };
  if (code === 3) return { kind: "cloud", label: "Overcast" };
  if (code === 45 || code === 48) return { kind: "fog", label: "Fog" };
  if (code >= 51 && code <= 57) return { kind: "drizzle", label: "Drizzle" };
  if (code >= 61 && code <= 65) return { kind: "rain", label: code >= 65 ? "Heavy rain" : code === 63 ? "Rain" : "Light rain" };
  if (code === 66 || code === 67) return { kind: "rain", label: "Freezing rain" };
  if (code >= 71 && code <= 77) return { kind: "snow", label: "Snow" };
  if (code >= 80 && code <= 82) return { kind: "rain", label: code === 82 ? "Violent showers" : "Rain showers" };
  if (code === 85 || code === 86) return { kind: "snow", label: "Snow showers" };
  if (code >= 95) return { kind: "storm", label: "Thunderstorm" };
  return { kind: "cloud", label: "Cloudy" };
}

/** How wet is it, on the same 4-step ladder the risk layer uses. */
export function rainIntensity(mmPerHour: number): "none" | "light" | "moderate" | "heavy" {
  if (mmPerHour >= 7.5) return "heavy";
  if (mmPerHour >= 2.5) return "moderate";
  if (mmPerHour >= 0.2) return "light";
  return "none";
}

type OmCurrent = {
  time: string;
  temperature_2m: number;
  precipitation: number;
  weather_code: number;
  wind_speed_10m: number;
  wind_gusts_10m: number;
  wind_direction_10m: number;
  is_day: number;
};
type OmItem = { latitude: number; longitude: number; current?: OmCurrent; hourly?: { precipitation?: (number | null)[] } };

const CHUNK = 50;

async function fetchChunk(points: WeatherPoint[], signal?: AbortSignal): Promise<WeatherNow[]> {
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(3)).join(","),
    longitude: points.map((p) => p.lon.toFixed(3)).join(","),
    current: "temperature_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day",
    hourly: "precipitation",
    forecast_hours: "24",
    timezone: "auto",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { signal });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  const json = (await res.json()) as OmItem | OmItem[];
  const items = Array.isArray(json) ? json : [json];
  const out: WeatherNow[] = [];
  items.forEach((it, i) => {
    const p = points[i];
    const c = it.current;
    if (!p || !c) return;
    const d = describeWmo(c.weather_code);
    out.push({
      id: p.id,
      lat: p.lat,
      lon: p.lon,
      tempC: c.temperature_2m,
      rainMm: c.precipitation ?? 0,
      rain24Mm: (it.hourly?.precipitation ?? []).reduce<number>((a, v) => a + (v ?? 0), 0),
      code: c.weather_code,
      kind: d.kind,
      label: d.label,
      windKmh: c.wind_speed_10m,
      gustKmh: c.wind_gusts_10m,
      windDir: c.wind_direction_10m,
      isDay: c.is_day === 1,
      time: c.time,
    });
  });
  return out;
}

export async function fetchWeather(points: WeatherPoint[], signal?: AbortSignal): Promise<WeatherNow[]> {
  if (points.length === 0) return [];
  const chunks: WeatherPoint[][] = [];
  for (let i = 0; i < points.length; i += CHUNK) chunks.push(points.slice(i, i + CHUNK));
  const parts = await Promise.all(chunks.map((c) => fetchChunk(c, signal).catch(() => [] as WeatherNow[])));
  return parts.flat();
}

export type RadarFrame = { time: number; path: string; nowcast: boolean };

export async function fetchRadar(signal?: AbortSignal): Promise<{ host: string; frames: RadarFrame[] }> {
  const res = await fetch("https://api.rainviewer.com/public/weather-maps.json", { signal });
  if (!res.ok) throw new Error(`RainViewer ${res.status}`);
  const j = (await res.json()) as {
    host: string;
    radar?: { past?: { time: number; path: string }[]; nowcast?: { time: number; path: string }[] };
  };
  const past = (j.radar?.past ?? []).map((f) => ({ ...f, nowcast: false }));
  const next = (j.radar?.nowcast ?? []).map((f) => ({ ...f, nowcast: true }));
  return { host: j.host, frames: [...past, ...next] };
}

/** Colour scheme 2 = "universal blue", smooth, no snow overlay. */
export const radarTileUrl = (host: string, path: string) => `${host}${path}/256/{z}/{x}/{y}/2/1_0.png`;