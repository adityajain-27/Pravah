from sqlalchemy.ext.asyncio import AsyncSession

from .segment_intersection import load_and_intersect
from .segment_impact_score import score
from .direct_secondary_impact import classify
from .segment_confidence import confidence


async def run(db: AsyncSession, zone, multi, spatial):
    rows = await load_and_intersect(db, zone["geometry"])
    out = []
    for r in rows:
        s = score(
            r,
            multi["severity"]["severity"],
            multi["incident"]["final_confidence"],
            spatial["agreement_score"],
            spatial["freshness_score"],
            spatial["conflict_score"],
        )
        kind = classify(r, s)
        if kind != "NONE":
            reasons = []
            if r["intersects"]:
                reasons.append("segment intersects inferred impact zone")
            if r["overlap_ratio"] > 0:
                reasons.append("spatial overlap with impact zone")
            if spatial["supporting_reports"]:
                reasons.append("nearby supporting reports")
            if spatial["conflict_score"]:
                reasons.append("confidence reduced by conflicting nearby evidence")
        out.append({
            "segment_id":     r["segment_id"],
            "impact_type":    kind,
            "impact_score":   round(s, 3),
            "confidence":     round(confidence(s, zone["confidence"]), 3),
            "reasons":        reasons if kind != "NONE" else ["nearby low-confidence influence"],
            "road_properties": r["road_properties"],
            "geometry":       r["geometry"],
        })
    return out
