-- Extend ZoneSource: add values present in administrative_zones.gpkg
ALTER TYPE "ZoneSource" ADD VALUE IF NOT EXISTS 'soi';
ALTER TYPE "ZoneSource" ADD VALUE IF NOT EXISTS 'nwdp_derived';
ALTER TYPE "ZoneSource" ADD VALUE IF NOT EXISTS 'nwdp';

-- Extend SettlementKind: add value present in settlements.gpkg
ALTER TYPE "SettlementKind" ADD VALUE IF NOT EXISTS 'administrative_hq';

-- Extend SettlementSource: add value present in settlements.gpkg
ALTER TYPE "SettlementSource" ADD VALUE IF NOT EXISTS 'soi';
