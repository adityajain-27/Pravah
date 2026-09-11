#!/usr/bin/env bash
# customize.sh — run osrm-customize, optionally with a segment-speed-file
#
# Usage:
#   ./customize.sh                          # baseline (no speed overrides)
#   ./customize.sh data/derived/seg.csv    # with a weights file
#
# Note: trigger_customize.py calls this indirectly via docker compose.
# Use this script for manual runs / debugging.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="$SCRIPT_DIR/../docker-compose.yml"

echo "=== osrm-customize: recomputing MLD weights ==="
echo "  Input: data/processed/ner_tagged.osrm"
if [ -f "data/processed/segment_weights.csv" ] || [ -n "${1:-}" ]; then
  if [ -n "${1:-}" ]; then
    cp "$1" data/processed/segment_weights.csv
  fi
  echo "  Segment weights: data/processed/segment_weights.csv"
  docker compose -f "$COMPOSE_FILE" --profile tools run --rm osrm-customize-weights
else
  echo "  (no segment_weights.csv — using baseline profile weights)"
  docker compose -f "$COMPOSE_FILE" --profile tools run --rm osrm-customize
fi

echo ""
echo "=== Customize complete. ==="
echo "  To hot-swap into running osrm-routed:"
echo "    docker compose -f osrm/docker-compose.yml --profile tools run --rm osrm-datastore"
echo "  Or run: python pipeline/trigger_customize.py --skip-verify"
