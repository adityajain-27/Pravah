#!/usr/bin/env bash
# ==============================================================================
# PRAVAH Router Module — Full EC2 Deployment Script
# Target OS: Ubuntu 22.04 / 24.04 LTS
# ==============================================================================
set -euo pipefail

echo "============================================================"
echo "  1. Updating System & Installing Docker"
echo "============================================================"
sudo apt update -y && sudo apt upgrade -y
sudo apt install -y curl git ca-certificates

# Install Docker using the official convenience script
if ! command -v docker &> /dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
  sudo systemctl enable --now docker
fi

echo "============================================================"
echo "  2. Setting up PRAVAH Router Directory"
echo "============================================================"
# If repository is not cloned yet:
# git clone https://github.com/<YOUR_ORG>/Pravah.git
# cd Pravah/router

# Ensure processed and raw directories exist
mkdir -p data/raw data/processed

# Move the transferred PBF into data/raw if uploaded to home directory
if [ -f "/home/ubuntu/ner_tagged.osm.pbf" ]; then
  mv /home/ubuntu/ner_tagged.osm.pbf data/raw/
fi

# Fallback: if PBF not found, download latest NER extract directly from Geofabrik
if [ ! -f "data/raw/ner_tagged.osm.pbf" ]; then
  echo "ner_tagged.osm.pbf not found in data/raw/. Downloading from Geofabrik..."
  curl -L -o data/raw/ner_tagged.osm.pbf \
    "https://download.geofabrik.de/asia/india/north-eastern-zone-latest.osm.pbf"
fi

echo "============================================================"
echo "  3. Running Step 1: OSRM Extract"
echo "============================================================"
sudo docker compose -f osrm/docker-compose.yml --profile tools run --rm osrm-extract

echo "============================================================"
echo "  4. Running Step 2: OSRM Partition (MLD Cells)"
echo "============================================================"
sudo docker compose -f osrm/docker-compose.yml --profile tools run --rm osrm-partition

echo "============================================================"
echo "  5. Running Step 3: OSRM Customize (Baseline Weights)"
echo "============================================================"
sudo docker compose -f osrm/docker-compose.yml --profile tools run --rm osrm-customize

echo "============================================================"
echo "  6. Starting nginx (proxies router.pravah-ner.tech -> :8080)"
echo "============================================================"
# Bind-mounted straight from the repo checkout, not a bare host file — a
# host file at e.g. /home/ubuntu/nginx/router.conf isn't tracked anywhere
# and gets silently lost on a fresh box. client_max_body_size in this conf
# matters: the disruption speed-override webhook payload is one row per
# real OSRM graph edge (see incidents.repository.js#findAllNonUnitSpeedSegments),
# which can be 20k+ edges / several MB, well past nginx's 1MB default.
sudo docker rm -f pravah-nginx 2>/dev/null || true
sudo docker run -d --name pravah-nginx --network host --restart unless-stopped \
  -v "$(pwd)/nginx/router.conf:/etc/nginx/conf.d/router.conf:ro" \
  nginx:stable

echo "============================================================"
echo "  7. Starting Live OSRM Daemon (osrm-routed on Port 5000)"
echo "============================================================"
sudo docker compose -f osrm/docker-compose.yml up -d osrm-routed

echo "Waiting for router service to become healthy..."
sleep 3

echo "============================================================"
echo "  8. Self-Test & Verification"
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