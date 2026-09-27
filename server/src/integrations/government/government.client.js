import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

// SACHET (NDMA Common Alerting Protocol portal) client.
//
// Three public, no-auth endpoints, chained:
//   1. RSS feed          -> list of currently active alert identifiers for a state
//   2. FetchXMLFile       -> full CAP <alert> for one identifier (event, severity,
//                            urgency, timing, district geocodes, polygon URL)
//   3. FetchPolygonXMLFile -> the lat/lon boundary for that alert's affected area
//
// NDMA's own "CAP XML Feed Integration Guide for Agencies" additionally
// documents an ETag/If-None-Match caching contract for FetchXMLFile: send
// back the ETag from the previous 200 response and the server replies 304
// (no body) if nothing changed. We honour that here per-identifier so a
// poll tick doesn't re-download unchanged alerts. Confirmed empirically:
// every alert tested so far returns a Polygon URL and a parseable polygon
// (see /docs notes) — but that isn't guaranteed by the spec, so callers
// must treat a missing/failed polygon as "no shape available", not an error.

const BASE_URL = env.SACHET_BASE_URL;
const RSS_PATH = "/cap_public_website/rss/rss_{state}.xml";
const CAP_XML_PATH = "/cap_public_website/FetchXMLFile";
const POLYGON_PATH = "/cap_public_website/FetchPolygonXMLFile";

// identifier -> { etag, xml } — process-local cache. Fine at single-instance
// scale (same caveat as dispatch.worker.js's setInterval poller); move to
// Redis (env.REDIS_URL already exists) if this ever runs on >1 API instance,
// or every instance re-downloads on its own first tick.
const capCache = new Map();

async function getText(url, { headers } = {}) {
  const res = await fetch(url, { headers });
  return res;
}

/**
 * Step 1 — list of alert identifiers currently published for a state's RSS feed.
 * `state` must be the exact slug SACHET uses (e.g. "kerala", "himachal") —
 * confirm slugs via https://sachet.ndma.gov.in/CapFeed, they are not
 * predictable from the state name alone.
 */
export async function fetchStateAlertIds(state) {
  const url = `${BASE_URL}${RSS_PATH.replace("{state}", state)}`;
  const res = await getText(url);

  if (!res.ok) {
    logger.warn(`SACHET RSS fetch failed for state=${state}: ${res.status}`);
    return [];
  }

  const xml = await res.text();
  // Lightweight regex parse (consistent with how the rest of this pipeline
  // was verified) — swap for a real XML parser (e.g. fast-xml-parser,
  // already a reasonable dependency to add) if the RSS structure ever
  // needs more than <guid>.
  const ids = [...xml.matchAll(/<guid[^>]*>([^<]+)<\/guid>/g)].map((m) => m[1].trim());
  return ids;
}

/**
 * Step 2 — full CAP alert XML for one identifier, with ETag caching.
 * Returns null if the alert can no longer be fetched (removed/expired).
 */
export async function fetchCapAlert(identifier) {
  const cached = capCache.get(identifier);
  const headers = cached?.etag ? { "If-None-Match": cached.etag } : {};

  const url = `${BASE_URL}${CAP_XML_PATH}?identifier=${encodeURIComponent(identifier)}`;
  const res = await getText(url, { headers });

  if (res.status === 304 && cached) {
    return cached.xml;
  }

  if (!res.ok) {
    logger.warn(`SACHET CAP XML fetch failed for identifier=${identifier}: ${res.status}`);
    return null;
  }

  const xml = await res.text();
  const etag = res.headers.get("etag") || undefined;
  capCache.set(identifier, { etag, xml });
  return xml;
}

/**
 * Step 3 — polygon boundary for one identifier. Returns [] rather than
 * throwing if the alert has no polygon or the fetch fails — callers should
 * fall back to the CAP alert's district geocodes for a coarser area.
 */
export async function fetchPolygon(identifier) {
  const url = `${BASE_URL}${POLYGON_PATH}?identifier=${encodeURIComponent(identifier)}`;
  const res = await getText(url);

  if (!res.ok) {
    logger.warn(`SACHET polygon fetch failed for identifier=${identifier}: ${res.status}`);
    return [];
  }

  const xml = await res.text();
  return parsePolygonXml(xml);
}

/**
 * "<lat>,<lon> <lat>,<lon> ..." inside <polygon>...</polygon> -> [[lat, lon], ...]
 */
export function parsePolygonXml(xmlText) {
  const match = /<polygon>([\s\S]*?)<\/polygon>/.exec(xmlText);
  if (!match) return [];

  return match[1]
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((pair) => {
      const [lat, lon] = pair.split(",").map(Number);
      return [lat, lon];
    })
    .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon));
}

/**
 * "<cap:valueName>LGD District Code</cap:valueName><cap:value>555</cap:value>"
 * repeated per <cap:area> -> ["555", "556", ...]. Used as the fallback
 * area signal when a polygon isn't available.
 */
export function parseLgdDistrictCodes(capXmlText) {
  const codes = [];
  const geocodeBlocks = capXmlText.matchAll(
    /<cap:geocode>\s*<cap:valueName>LGD District Code<\/cap:valueName>\s*<cap:value>([^<]+)<\/cap:value>\s*<\/cap:geocode>/g,
  );
  for (const m of geocodeBlocks) codes.push(m[1].trim());
  return codes;
}

/**
 * Minimal CAP <info> field extraction — first <info> block only (SACHET
 * repeats one block per language; English is first in every sample seen).
 * Swap for a real XML parser if multi-language fields are ever needed
 * downstream.
 */
export function parseCapInfo(capXmlText) {
  const field = (tag) => {
    const m = new RegExp(`<cap:${tag}>([^<]*)<\/cap:${tag}>`).exec(capXmlText);
    return m ? m[1].trim() : null;
  };

  return {
    identifier: field("identifier"),
    sender: field("sender"),
    sent: field("sent"),
    event: field("event"),
    urgency: field("urgency"),
    severity: field("severity"),
    certainty: field("certainty"),
    effective: field("effective"),
    onset: field("onset"),
    expires: field("expires"),
    headline: field("headline"),
    description: field("description"),
    instruction: field("instruction"),
    areaDesc: field("areaDesc"),
  };
}

/**
 * Full pipeline for one state: RSS -> CAP XML -> polygon, for every
 * currently-listed alert. Returns structured objects ready for
 * alerts.service.js#ingestGovernmentAlert.
 */
export async function pollState(state) {
  const ids = await fetchStateAlertIds(state);
  const alerts = [];

  for (const identifier of ids) {
    const capXml = await fetchCapAlert(identifier);
    if (!capXml) continue;

    const info = parseCapInfo(capXml);
    const districtCodes = parseLgdDistrictCodes(capXml);
    const polygon = await fetchPolygon(identifier);

    alerts.push({ ...info, state, districtCodes, polygon });
  }

  return alerts;
}
