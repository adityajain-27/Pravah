import { env } from "../config/env.js";
import { fetchJson } from "./http.js";

function urlFor(path) {
  return new URL(path, `${env.IMD_BASE_URL.replace(/\/$/, "")}/`).toString();
}

function authHeaders() {
  if (!env.IMD_API_KEY) return {};
  return env.IMD_API_KEY_HEADER.toLowerCase() === "authorization"
    ? { Authorization: `Bearer ${env.IMD_API_KEY}` }
    : { [env.IMD_API_KEY_HEADER]: env.IMD_API_KEY };
}

// IMD's public API documentation lists these district endpoints. An
// installation with a whitelisted/private IMD endpoint can override both
// paths and the key header without changing ingestion code.
export function fetchDistrictRainfall() {
  return fetchJson(urlFor(env.IMD_RAINFALL_PATH), { headers: authHeaders(), source: "IMD district rainfall" });
}

export function fetchDistrictWarnings() {
  return fetchJson(urlFor(env.IMD_WARNINGS_PATH), { headers: authHeaders(), source: "IMD district warnings" });
}
