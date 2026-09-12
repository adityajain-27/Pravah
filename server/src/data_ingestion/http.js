import { logger } from "../config/logger.js";

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRIES = 2;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetch JSON from a government feed with a bounded retry policy.  Callers
 * receive an error with no response body attached, so an upstream response
 * cannot accidentally put credentials or large payloads into application logs.
 */
export async function fetchJson(url, {
  headers = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retries = DEFAULT_RETRIES,
  source = "external feed",
} = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`${source} returned HTTP ${response.status}`);
      }
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("json")) {
        throw new Error(`${source} returned a non-JSON response`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(250 * (2 ** attempt));
    }
  }
  logger.warn({ err: lastError, source }, "data ingestion request failed");
  throw lastError;
}
