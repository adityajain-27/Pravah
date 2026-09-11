from datetime import datetime, timezone, timedelta
from typing import Dict, Any

SCENARIOS: Dict[str, Dict[str, Any]] = {
    "scenario_1": {
        "id": "scenario_1",
        "name": "Scenario 1: Text + GPS Report",
        "description": "Text description and GPS location reporting a landslide on NH-13 Trans-Arunachal Highway.",
        "report": {
            "report_id": "REP-SC1-001",
            "reporter_id": "OFFICER-TAWANG-01",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 27.5872,
            "longitude": 91.8675,
            "gps_accuracy_meters": 10.0,
            "text": "Heavy rainfall caused mud and rocks to fall on the road. Vehicles are completely unable to pass.",
            "photo_urls": [],
            "video_urls": [],
            "voice_url": None,
            "selected_incident_type": "LANDSLIDE",
            "selected_severity": "HIGH",
            "accessibility_status": "COMPLETELY_BLOCKED",
            "metadata": {"source": "mobile_app", "device": "Android Handheld"}
        }
    },
    "scenario_2": {
        "id": "scenario_2",
        "name": "Scenario 2: Photo + GPS Report",
        "description": "Photo evidence and GPS location reporting waterlogging in Silchar, Assam.",
        "report": {
            "report_id": "REP-SC2-002",
            "reporter_id": "OFFICER-SILCHAR-04",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 24.8333,
            "longitude": 92.7789,
            "gps_accuracy_meters": 12.5,
            "text": None,
            "photo_urls": ["/data/media/flood_submerged_road.jpg"],
            "video_urls": [],
            "voice_url": None,
            "selected_incident_type": "FLOOD",
            "selected_severity": "HIGH",
            "accessibility_status": "PARTIALLY_BLOCKED",
            "metadata": {"source": "field_camera"}
        }
    },
    "scenario_3": {
        "id": "scenario_3",
        "name": "Scenario 3: Voice + GPS Report",
        "description": "Voice audio recording and GPS coordinates reporting a fallen tree in Shillong, Meghalaya.",
        "report": {
            "report_id": "REP-SC3-003",
            "reporter_id": "DRIVER-SHILLONG-88",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 25.5788,
            "longitude": 91.8931,
            "gps_accuracy_meters": 8.0,
            "text": None,
            "photo_urls": [],
            "video_urls": [],
            "voice_url": "/data/media/tree_fallen_report.wav",
            "selected_incident_type": None,
            "selected_severity": "MODERATE",
            "accessibility_status": "PASSABLE_SINGLE_LANE",
            "metadata": {"source": "voice_assistant"}
        }
    },
    "scenario_4": {
        "id": "scenario_4",
        "name": "Scenario 4: Video + GPS Report",
        "description": "Video clip and GPS location showing road surface breakdown near Gangtok, Sikkim.",
        "report": {
            "report_id": "REP-SC4-004",
            "reporter_id": "PATROL-SIKKIM-02",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 27.3389,
            "longitude": 88.6123,
            "gps_accuracy_meters": 15.0,
            "text": None,
            "photo_urls": [],
            "video_urls": ["/data/media/road_damage_video.mp4"],
            "voice_url": None,
            "selected_incident_type": "ROAD_DAMAGE",
            "selected_severity": "MODERATE",
            "accessibility_status": "HAZARDOUS_PASSABLE",
            "metadata": {"source": "dashcam"}
        }
    },
    "scenario_5": {
        "id": "scenario_5",
        "name": "Scenario 5: Fully Multimodal Report",
        "description": "Text, GPS, Photo, Video, and Voice all submitted together for major bridge damage on NH-27 East-West corridor.",
        "report": {
            "report_id": "REP-SC5-005",
            "reporter_id": "DISASTER-MGMT-GUWAHATI",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 26.1445,
            "longitude": 91.7362,
            "gps_accuracy_meters": 5.0,
            "text": "Bridge support structure damaged near river bank. Structural cracks visible. Heavy trucks stopped.",
            "photo_urls": ["/data/media/bridge_crack_photo.jpg"],
            "video_urls": ["/data/media/bridge_inspection.mp4"],
            "voice_url": "/data/media/bridge_audio_report.wav",
            "selected_incident_type": "BRIDGE_DAMAGE",
            "selected_severity": "CRITICAL",
            "accessibility_status": "COMPLETELY_BLOCKED",
            "metadata": {"source": "command_center_mobile"}
        }
    },
    "scenario_6": {
        "id": "scenario_6",
        "name": "Scenario 6: Duplicate Reports",
        "description": "A second field officer submits another report 5 minutes later at the same NH-13 location, triggering duplicate merging.",
        "report": {
            "report_id": "REP-SC6-006",
            "reporter_id": "OFFICER-TAWANG-02",
            "timestamp": (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat(),
            "latitude": 27.5875,  # 35 meters away
            "longitude": 91.8678,
            "gps_accuracy_meters": 12.0,
            "text": "Landslide blocking NH-13 corridor. Rocks on road.",
            "photo_urls": ["/data/media/landslide_debris_photo2.jpg"],
            "video_urls": [],
            "voice_url": None,
            "selected_incident_type": "ROAD_BLOCKAGE",
            "selected_severity": "HIGH",
            "accessibility_status": "COMPLETELY_BLOCKED",
            "metadata": {"source": "field_app"}
        }
    },
    "scenario_7": {
        "id": "scenario_7",
        "name": "Scenario 7: Partial Data Report",
        "description": "Report submitted with text and approximate coordinates, missing timestamp and media.",
        "report": {
            "report_id": "REP-SC7-007",
            "reporter_id": "CITIZEN-9921",
            "timestamp": None,
            "latitude": 25.2678,
            "longitude": 94.0234,
            "gps_accuracy_meters": 75.0,
            "text": "Truck overturned blocking one lane near Senapati.",
            "photo_urls": [],
            "video_urls": [],
            "voice_url": None,
            "selected_incident_type": "VEHICLE_INCIDENT",
            "selected_severity": "MODERATE",
            "accessibility_status": "PARTIALLY_BLOCKED",
            "metadata": {"source": "web_portal"}
        }
    },
    "scenario_8": {
        "id": "scenario_8",
        "name": "Scenario 8: Critical Incident",
        "description": "Major total road blockage on critical logistics corridor triggering CRITICAL ALERT.",
        "report": {
            "report_id": "REP-SC8-008",
            "reporter_id": "CHIEF-LOGISTICS-OFFICER",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 27.5872,
            "longitude": 91.8675,
            "gps_accuracy_meters": 4.0,
            "text": "Catastrophic hill collapse on NH-13 Trans-Arunachal Highway. Entire 50m road segment destroyed. Zero access.",
            "photo_urls": ["/data/media/landslide_catastrophic.jpg"],
            "video_urls": ["/data/media/hillside_collapse.mp4"],
            "voice_url": "/data/media/critical_audio.mp3",
            "selected_incident_type": "LANDSLIDE",
            "selected_severity": "CRITICAL",
            "accessibility_status": "COMPLETELY_BLOCKED",
            "metadata": {"priority": "EMERGENCY"}
        }
    },
    "scenario_9": {
        "id": "scenario_9",
        "name": "Scenario 9: Incident Lifecycle Progress",
        "description": "Demonstrates status update: MITIGATION_IN_PROGRESS on an active incident.",
        "report": {
            "report_id": "REP-SC9-009",
            "reporter_id": "BRO-ENGINEER-01",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 27.5872,
            "longitude": 91.8675,
            "gps_accuracy_meters": 5.0,
            "text": "Border Roads Organisation heavy machinery deployed. Excavators clearing landslide debris.",
            "photo_urls": ["/data/media/excavator_clearing.jpg"],
            "video_urls": [],
            "voice_url": None,
            "selected_incident_type": "LANDSLIDE",
            "selected_severity": "MODERATE",
            "accessibility_status": "PASSABLE_SINGLE_LANE",
            "metadata": {"action": "mitigation_update"}
        }
    },
    "scenario_10": {
        "id": "scenario_10",
        "name": "Scenario 10: Incident Resolution",
        "description": "Landslide fully cleared, road restored to fully accessible status with RESOLUTION alert.",
        "report": {
            "report_id": "REP-SC10-010",
            "reporter_id": "BRO-ENGINEER-01",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "latitude": 27.5872,
            "longitude": 91.8675,
            "gps_accuracy_meters": 5.0,
            "text": "Debris completely cleared. Traffic resumed normally in both lanes on NH-13.",
            "photo_urls": ["/data/media/road_cleared_photo.jpg"],
            "video_urls": [],
            "voice_url": None,
            "selected_incident_type": "LANDSLIDE",
            "selected_severity": "LOW",
            "accessibility_status": "FULLY_ACCESSIBLE",
            "metadata": {"action": "resolution"}
        }
    }
}
