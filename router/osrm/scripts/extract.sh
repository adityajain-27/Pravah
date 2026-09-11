#!/usr/bin/env bash
# extract.sh — run osrm-extract with the NER truck profile
# Must be run from the repo root (router/) or any directory.
# Requires: Docker, docker-compose.yml in osrm/

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="$SCRIPT_DIR/../docker-compose.yml"

echo "=== osrm-extract: tagging PBF + generating routing graph ==="
echo "  Profile:   profiles/ner_truck_profile.lua"
echo "  Input:     data/raw/ner_tagged.osm.pbf"
echo "  Output:    data/processed/ner_tagged.osrm.*"
echo ""

docker compose -f "$COMPOSE_FILE" --profile tools run --rm osrm-extract

echo ""
echo "=== Extract complete. Next: run partition.sh ==="
