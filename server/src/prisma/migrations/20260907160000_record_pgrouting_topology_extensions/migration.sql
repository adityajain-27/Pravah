-- Records extensions that were already created manually on RDS
-- (pgrouting, postgis_topology) so migration history matches the
-- real database. No-op if they already exist; safe to apply anywhere.

CREATE EXTENSION IF NOT EXISTS pgrouting;
CREATE EXTENSION IF NOT EXISTS postgis_topology;
