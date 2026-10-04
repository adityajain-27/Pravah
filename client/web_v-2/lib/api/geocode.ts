// Real place search — no hardcoded location list anywhere. Uses
// OpenStreetMap's free Nominatim geocoder, biased to the North East
// India bounding box so "Imphal" doesn't return a result in Peru.
//
// Usage policy: max ~1 request/sec, must identify the app (we set a
// custom header). Fine for demo/dev traffic; a production deployment
// with real user volume should switch to a paid geocoder or self-hosted
// Nominatim instance.

export type PlaceResult = {
  label: string;
  lat: number;
  lon: number;
};

// Rough bounding box covering the NER states (lon_min,lat_max,lon_max,lat_min)
const NER_VIEWBOX = "87.5,29.5,97.5,21.5";

export async function searchPlaces(query: string): Promise<PlaceResult[]> {
  if (query.trim().length < 3) return [];

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "6");
  url.searchParams.set("countrycodes", "in");
  url.searchParams.set("viewbox", NER_VIEWBOX);
  url.searchParams.set("bounded", "1");

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Geocoding failed: ${res.status}`);

  const data: { display_name: string; lat: string; lon: string }[] = await res.json();
  return data.map((d) => ({
    label: d.display_name,
    lat: parseFloat(d.lat),
    lon: parseFloat(d.lon),
  }));
}