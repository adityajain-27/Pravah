// Pure geometry helpers (no Leaflet import).

/** Initial bearing in degrees clockwise from north, from a to b. */
export function bearing(a: [number, number], b: [number, number]): number {
  const toRad = Math.PI / 180;
  const [lat1, lon1] = [a[0] * toRad, a[1] * toRad];
  const [lat2, lon2] = [b[0] * toRad, b[1] * toRad];
  const y = Math.sin(lon2 - lon1) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
  return (Math.atan2(y, x) / toRad + 360) % 360;
}

/** Approximate distance in meters (equirectangular; fine for ping-to-ping). */
export function approxMeters(a: [number, number], b: [number, number]): number {
  const dLat = (b[0] - a[0]) * 111_320;
  const dLon = (b[1] - a[1]) * 111_320 * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLon);
}

type Pt = { x: number; y: number };

/**
 * Perpendicular tick marks every `spacing` px along a pixel-space polyline.
 * Returns pairs of endpoints, each tick `2 * half` px long.
 */
export function computeTicks(points: Pt[], spacing: number, half: number, maxTicks = 400): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  let carry = spacing / 2;
  for (let i = 1; i < points.length && out.length < maxTicks; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    const ux = dx / len;
    const uy = dy / len;
    let d = carry;
    while (d <= len && out.length < maxTicks) {
      const cx = a.x + ux * d;
      const cy = a.y + uy * d;
      out.push([
        { x: cx - uy * half, y: cy + ux * half },
        { x: cx + uy * half, y: cy - ux * half },
      ]);
      d += spacing;
    }
    carry = d - len;
  }
  return out;
}

/** Point halfway along a Leaflet [lat,lng] path with the local bearing there. */
export function midpointWithBearing(path: [number, number][]): { point: [number, number]; bearing: number } | null {
  if (path.length < 2) return null;
  const legs: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const d = approxMeters(path[i - 1], path[i]);
    legs.push(d);
    total += d;
  }
  let target = total / 2;
  for (let i = 0; i < legs.length; i++) {
    if (target <= legs[i] || i === legs.length - 1) {
      const t = legs[i] === 0 ? 0 : Math.min(1, target / legs[i]);
      const a = path[i];
      const b = path[i + 1];
      return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], bearing: bearing(a, b) };
    }
    target -= legs[i];
  }
  return null;
}
