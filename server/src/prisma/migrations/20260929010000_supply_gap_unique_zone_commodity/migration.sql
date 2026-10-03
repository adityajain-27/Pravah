-- supply_gaps had no unique constraint on (zone_id, commodity_type), so
-- the seed script's "ON CONFLICT DO NOTHING" never matched anything and
-- every re-run inserted fresh duplicate rows for the same zone+commodity
-- (that's the "same card 3x" bug on the Situational Awareness dashboard).
--
-- Step 1 removes the duplicates that already exist, keeping the
-- lowest gap_id (the original row) per zone_id+commodity_type pair.
-- Step 2 adds the constraint so it can't happen again.

-- DedupeExistingRows
DELETE FROM "supply_gaps" a
USING "supply_gaps" b
WHERE a."gap_id" > b."gap_id"
  AND a."zone_id" IS NOT DISTINCT FROM b."zone_id"
  AND a."commodity_type" = b."commodity_type";

-- AddUniqueConstraint
ALTER TABLE "supply_gaps"
  ADD CONSTRAINT "supply_gaps_zone_id_commodity_type_key"
  UNIQUE ("zone_id", "commodity_type");
