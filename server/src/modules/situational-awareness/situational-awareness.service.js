import * as repo from "./situational-awareness.repository.js";

export function getSupplyGaps({ zone_id, severity, is_cut_off }) {
  return repo.listSupplyGaps({ zone_id, severity, is_cut_off });
}

// bottlenecks rows carry segment_ids as BigInt[] (text-cast in SQL already
// via ::text, so no BigInt-to-string reshape needed here) — kept as a thin
// pass-through in case ranking/shaping logic grows later.
export async function getBottlenecks({ limit }) {
  return repo.bottlenecks({ limit });
}
