#!/usr/bin/env bash
# partition.sh — run osrm-partition to build MLD cell hierarchy
# Must run after extract.sh.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="$SCRIPT_DIR/../docker-compose.yml"

echo "=== osrm-partition: building Multi-Level Dijkstra hierarchy ==="
echo "  Input: data/processed/ner_tagged.osrm"
echo ""

docker compose -f "$COMPOSE_FILE" --profile tools run --rm osrm-partition

echo ""
echo "=== Partition complete. Next: run customize.sh ==="
