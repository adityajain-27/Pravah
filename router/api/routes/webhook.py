"""
api/routes/webhook.py
=====================
Webhook endpoints for receiving speed updates and triggering OSRM customization.

Endpoints:
  POST /webhook/segments   → Accepts disrupted road segments where speed coefficient != 1,
                             writes them to segment_weights.csv, runs osrm-customize,
                             and returns an OK response.
"""

from __future__ import annotations

import logging
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional, Union

import pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(tags=["webhook"])
log = logging.getLogger("router.webhook")

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
# Must be a real host-shared mount, not a path inside this container's own
# throwaway filesystem — trigger_customize.py hands this same file to
# `docker compose run osrm-customize-weights`, a SIBLING container spawned
# against the host's Docker daemon (see that file's ROUTER_HOST_ROOT
# comment). Writing to data/processed/ only means something if that
# directory is bind-mounted from the host — same volume osrm-routed already
# uses (osrm/docker-compose.yml's `../data/processed:/processed`) — which is
# why the container run command mounts ROUTER_HOST_ROOT/data at REPO_ROOT/data.
PROCESSED_DIR = REPO_ROOT / "data" / "processed"
WEIGHTS_CSV_PATH = PROCESSED_DIR / "segment_weights.csv"
OSRM_MIN_SPEED = 1.0  # km/h; minimum valid speed for OSRM graph


class SegmentSpeedItem(BaseModel):
    segment_id: Optional[Union[int, str]] = None
    from_node: int = Field(..., description="Source OSM node ID")
    to_node: int = Field(..., description="Target OSM node ID")
    base_speed: Optional[float] = None
    current_speed: Optional[float] = None
    speed_coefficient: Optional[float] = None
    speed: Optional[float] = Field(None, description="Direct speed override in km/h")


class DisruptionWebhookPayload(BaseModel):
    disruption_id: Optional[int] = None
    segments: List[SegmentSpeedItem] = Field(default_factory=list)


@router.post("/webhook/segments")
@router.post("/webhook/disruptions")
@router.post("/webhook")
async def receive_disruption_webhook(payload: DisruptionWebhookPayload) -> dict:
    """
    Receive all segments where speed coefficient is not 1 (current_speed < base_speed),
    write them into data/processed/segment_weights.csv, trigger osrm-customize,
    and return an OK response.
    """
    try:
        PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

        rows = []
        for s in payload.segments:
            # Determine the speed to use (prefer explicitly passed speed, else current_speed)
            spd = s.speed if s.speed is not None else s.current_speed
            if spd is None:
                spd = OSRM_MIN_SPEED
            # Clamp to minimum 1.0 km/h for OSRM internals
            spd_clamped = round(max(OSRM_MIN_SPEED, float(spd)), 3)
            rows.append({
                "from_node": int(s.from_node),
                "to_node": int(s.to_node),
                "speed": spd_clamped,
            })

        df = pd.DataFrame(rows, columns=["from_node", "to_node", "speed"])
        # header=False — osrm-customize's --segment-speed-file parser
        # (csv_file_parser.hpp) expects bare from_node,to_node,speed rows and
        # rejects a header row as "malformed on line 1", which failed
        # osrm-customize on every real disruption webhook once the Docker
        # access/path issues above were fixed.
        df.to_csv(WEIGHTS_CSV_PATH, index=False, header=False)
        log.info("Written %d segment speeds to %s", len(df), WEIGHTS_CSV_PATH)

        # Trigger OSRM customization script if available
        trigger_script = REPO_ROOT / "pipeline" / "trigger_customize.py"
        customized = False
        customize_error = None

        if trigger_script.exists():
            try:
                cmd = [sys.executable, str(trigger_script)]
                # Run trigger script
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=60,
                )
                if proc.returncode == 0:
                    customized = True
                    log.info("trigger_customize succeeded: %s", proc.stdout[-500:] if proc.stdout else "")
                else:
                    customize_error = proc.stderr[-500:] if proc.stderr else f"Exit code {proc.returncode}"
                    log.warning("trigger_customize exited with %d: %s", proc.returncode, customize_error)
            except Exception as e:
                customize_error = str(e)
                log.warning("Could not execute trigger_customize: %s", e)

        return {
            "status": "ok",
            "message": "OSRM customized successfully" if customized else "Segment speeds updated; customization recorded",
            "disruption_id": payload.disruption_id,
            "segments_count": len(rows),
            "customized": customized,
            "customize_error": customize_error,
            "weights_file": str(WEIGHTS_CSV_PATH),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    except Exception as exc:
        log.error("Webhook processing failed: %s", exc)
        raise HTTPException(status_code=500, detail=f"Failed to process segments: {exc}")
