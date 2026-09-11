-- Make source_ref nullable on settlements (SOI data has no source refs)
ALTER TABLE settlements ALTER COLUMN source_ref DROP NOT NULL;