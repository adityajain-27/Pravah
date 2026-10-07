#!/usr/bin/env bash
# ==============================================================================
# PRAVAH Router Module — Full EC2 Deployment Script
# Target OS: Ubuntu 22.04 / 24.04 LTS
# ==============================================================================
set -euo pipefail

echo "============================================================"
echo "  1. Checking System & Docker"
echo "============================================================"
if ! command -v docker &> /dev/null; then
  sudo apt update -y && sudo apt upgrade -y
  sudo apt install -y curl git ca-certificates
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
  sudo systemctl enable --now docker
fi

if docker info &> /dev/null; then
  DOCKER_CMD="docker"
else
  DOCKER_CMD="sudo docker"
fi
echo "Using Docker command: $DOCKER_CMD"

echo "============================================================"
echo "  2. Setting up PRAVAH Router Directory"
echo "============================================================"
# Ensure processed and raw directories exist
mkdir -p data/raw data/processed

# Move or copy the PBF into data/raw/ner_tagged.osm.pbf if located in /home/ubuntu or named north-eastern-zone-*.osm.pbf
if [ -f "/home/ubuntu/ner_tagged.osm.pbf" ]; then
  mv /home/ubuntu/ner_tagged.osm.pbf data/raw/
elif [ -f "data/raw/north-eastern-zone-260329.osm.pbf" ] && [ ! -f "data/raw/ner_tagged.osm.pbf" ]; then
  cp data/raw/north-eastern-zone-260329.osm.pbf data/raw/ner_tagged.osm.pbf
fi

# Move any 6-part baseline weight CSVs if uploaded to /home/ubuntu
if compgen -G "/home/ubuntu/segment_weights_part*.csv" > /dev/null; then
  mv /home/ubuntu/segment_weights_part*.csv data/processed/
fi

# Verify that the 6 baseline weight CSV chunks exist in data/processed/
if ! compgen -G "data/processed/segment_weights_part*.csv" > /dev/null; then
  echo "ERROR: No data/processed/segment_weights_part*.csv files found! Ensure git pull fetched all 6 parts."
  exit 1
fi

# Fallback: if PBF not found, download latest NER extract directly from Geofabrik
if [ ! -f "data/raw/ner_tagged.osm.pbf" ]; then
  echo "ner_tagged.osm.pbf not found in data/raw/. Downloading from Geofabrik..."
  curl -L -o data/raw/ner_tagged.osm.pbf \
    "https://download.geofabrik.de/asia/india/north-eastern-zone-latest.osm.pbf"
fi

echo "============================================================"
echo "  3. Running Step 1: OSRM Extract (Way Filter + Turn Penalties)"
echo "============================================================"
# Stop any existing osrm-routed daemon before rebuilding static graph files
$DOCKER_CMD compose -f osrm/docker-compose.yml down 2>/dev/null || true
$DOCKER_CMD compose -f osrm/docker-compose.yml --profile tools run --rm osrm-extract

echo "============================================================"
echo "  4. Running Step 2: OSRM Partition (MLD Cells)"
echo "============================================================"
$DOCKER_CMD compose -f osrm/docker-compose.yml --profile tools run --rm osrm-partition

echo "============================================================"
echo "  5. Running Step 3: OSRM Customize (Segment-Level base_speed + base_rate)"
echo "============================================================"
$DOCKER_CMD compose -f osrm/docker-compose.yml --profile tools run --rm osrm-customize

echo "============================================================"
echo "  6. Running Step 4: OSRM Datastore (Load Graph into Shared Memory)"
echo "============================================================"
$DOCKER_CMD compose -f osrm/docker-compose.yml --profile tools run --rm osrm-datastore

echo "============================================================"
echo "  7. Starting nginx (proxies router.pravah-ner.tech -> :8080)"
echo "============================================================"
# Bind-mounted straight from the repo checkout so nginx/router.conf is version-
# controlled. client_max_body_size 20m in router.conf ensures webhook payloads
# containing thousands of consecutive (from_node, to_node, speed, rate) vertex
# pairs for large flood/landslide polygons never hit nginx's 1MB default limit.
$DOCKER_CMD rm -f pravah-nginx 2>/dev/null || true
$DOCKER_CMD run -d --name pravah-nginx --network host --restart unless-stopped \
  -v "$(pwd)/nginx/router.conf:/etc/nginx/conf.d/router.conf:ro" \
  nginx:stable

echo "============================================================"
echo "  8. Starting Live OSRM Daemon (osrm-routed on Port 5000)"
echo "============================================================"
$DOCKER_CMD compose -f osrm/docker-compose.yml up -d --force-recreate osrm-routed

echo "Waiting for router service to become healthy..."
sleep 3

echo "============================================================"
echo "  9. Self-Test & Verification"
echo "============================================================"
RESPONSE=$(curl -s "http://localhost:5000/nearest/v1/driving/92.0,24.0")
echo "Health Ping Response:"
echo "$RESPONSE"

echo ""
ROUTE_TEST=$(curl -s "http://localhost:5000/route/v1/driving/91.7362,26.1825;91.8933,25.5788?overview=false")
echo "Guwahati -> Shillong Route Test:"
echo "$ROUTE_TEST"

echo ""
echo "============================================================"
echo "  DEPLOYMENT COMPLETE! Router is live on port 5000"
echo "============================================================"