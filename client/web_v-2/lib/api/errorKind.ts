import { ApiError } from "@/lib/api/http";
import { RouterError } from "@/lib/api/logistics";
import type { ErrorKind } from "@/components/ui/error-state";

/** Maps any API/network failure to the ErrorState kind used across the app. */
export function errorKind(e: unknown): ErrorKind {
  if (e instanceof ApiError) {
    if (e.status === 401) return "session_expired";
    if (e.status === 403) return "forbidden";
    if (e.status === 429 || e.code === "RATE_LIMITED") return "rate_limited";
    if (e.status === 422 && e.code === "NO_SAFE_ROUTE") return "no_safe_route";
    if (e.status === 502 || e.status === 503 || e.status === 504) return "unavailable";
    return "generic";
  }
  if (e instanceof RouterError) {
    if (e.osrmCode === "NoRoute") return "no_safe_route";
    if (e.status === 429) return "rate_limited";
    if (e.status >= 500) return "unavailable";
    return "generic";
  }
  // fetch() rejects with a TypeError when the host cannot be reached at all.
  if (e instanceof TypeError) return "unavailable";
  return "generic";
}
