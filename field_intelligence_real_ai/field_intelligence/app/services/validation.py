from datetime import datetime, timezone, timedelta
from typing import List
from app.config import settings
from app.schemas.field_report import (
    FieldReport, ValidationResult, CompletenessScore, 
    RegionStatus, TimestampStatus, MediaValidation
)

class ValidationEngine:
    @staticmethod
    def validate_report(report: FieldReport) -> ValidationResult:
        warnings: List[str] = []
        
        # 1. GPS Validation
        region_status = ValidationEngine._validate_gps(report, warnings)
        
        # 2. Timestamp Validation
        timestamp_status = ValidationEngine._validate_timestamp(report, warnings)
        
        # 3. Media Validation
        media_validations = ValidationEngine._validate_media(report, warnings)
        
        # 4. Data Completeness Score
        completeness = ValidationEngine.calculate_completeness(report)
        
        # System valid if at least text OR photo OR voice OR video is present along with minimal location or details
        is_valid = completeness.overall_score > 0.15
        if not is_valid:
            warnings.append("Report has insufficient information to process.")
            
        return ValidationResult(
            is_valid=is_valid,
            completeness=completeness,
            region_status=region_status,
            timestamp_status=timestamp_status,
            media_validations=media_validations,
            warnings=warnings
        )
    
    @staticmethod
    def calculate_completeness(report: FieldReport) -> CompletenessScore:
        weights = {
            "text": 0.25,
            "gps": 0.35,
            "photos": 0.20,
            "voice": 0.10,
            "video": 0.10
        }
        
        present = []
        missing = []
        details = {}
        total_score = 0.0
        
        if report.text and len(report.text.strip()) > 3:
            present.append("text")
            total_score += weights["text"]
            details["text"] = weights["text"]
        else:
            missing.append("text")
            details["text"] = 0.0
            
        if report.latitude is not None and report.longitude is not None:
            present.append("gps")
            total_score += weights["gps"]
            details["gps"] = weights["gps"]
        else:
            missing.append("gps")
            details["gps"] = 0.0
            
        if report.photo_urls and len(report.photo_urls) > 0:
            present.append("photos")
            total_score += weights["photos"]
            details["photos"] = weights["photos"]
        else:
            missing.append("photos")
            details["photos"] = 0.0
            
        if report.voice_url and len(report.voice_url.strip()) > 0:
            present.append("voice")
            total_score += weights["voice"]
            details["voice"] = weights["voice"]
        else:
            missing.append("voice")
            details["voice"] = 0.0
            
        if report.video_urls and len(report.video_urls) > 0:
            present.append("video")
            total_score += weights["video"]
            details["video"] = weights["video"]
        else:
            missing.append("video")
            details["video"] = 0.0

        return CompletenessScore(
            overall_score=round(total_score, 2),
            present_fields=present,
            missing_fields=missing,
            details=details
        )
        
    @staticmethod
    def _validate_gps(report: FieldReport, warnings: List[str]) -> RegionStatus:
        if report.latitude is None or report.longitude is None:
            warnings.append("GPS coordinates missing from field report.")
            return RegionStatus.UNKNOWN
            
        lat, lon = report.latitude, report.longitude
        
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            warnings.append(f"Invalid GPS coordinates range: lat={lat}, lon={lon}")
            return RegionStatus.OUT_OF_REGION

        # Buffer for NEAR_REGION (~1 degree lat/lon buffer)
        lat_buffer = 1.2
        lon_buffer = 1.2
        
        if (settings.NER_LAT_MIN <= lat <= settings.NER_LAT_MAX) and (settings.NER_LON_MIN <= lon <= settings.NER_LON_MAX):
            return RegionStatus.IN_REGION
        elif (settings.NER_LAT_MIN - lat_buffer <= lat <= settings.NER_LAT_MAX + lat_buffer) and (settings.NER_LON_MIN - lon_buffer <= lon <= settings.NER_LON_MAX + lon_buffer):
            warnings.append("Report coordinates are slightly outside core NER boundary (Near Region).")
            return RegionStatus.NEAR_REGION
        else:
            warnings.append("Report coordinates are outside North Eastern Region boundary.")
            return RegionStatus.OUT_OF_REGION

    @staticmethod
    def _validate_timestamp(report: FieldReport, warnings: List[str]) -> TimestampStatus:
        if not report.timestamp:
            warnings.append("Timestamp missing; defaulted to current server time.")
            return TimestampStatus.UNKNOWN
            
        now = datetime.now(timezone.utc)
        ts = report.timestamp
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)

        age = now - ts
        
        if age < timedelta(seconds=-300):  # > 5 minutes in future
            warnings.append("Timestamp appears to be in the future.")
            return TimestampStatus.UNKNOWN
        elif age <= timedelta(hours=3):
            return TimestampStatus.FRESH
        elif age <= timedelta(hours=24):
            return TimestampStatus.RECENT
        elif age <= timedelta(days=7):
            return TimestampStatus.STALE
        else:
            warnings.append("Report timestamp is over 7 days old (Historical).")
            return TimestampStatus.HISTORICAL

    @staticmethod
    def _validate_media(report: FieldReport, warnings: List[str]) -> List[MediaValidation]:
        validations = []
        valid_img_exts = [".jpg", ".jpeg", ".png", ".webp"]
        valid_video_exts = [".mp4", ".mov", ".avi", ".mkv"]
        valid_audio_exts = [".mp3", ".wav", ".m4a", ".aac", ".ogg"]

        for url in report.photo_urls:
            ext = "." + url.split(".")[-1].lower() if "." in url else ""
            is_valid = ext in valid_img_exts or url.startswith("data:image/") or url.startswith("http")
            validations.append(MediaValidation(
                media_url=url,
                media_type="photo",
                is_valid=is_valid,
                error_message=None if is_valid else f"Unsupported image extension '{ext}'"
            ))
            if not is_valid:
                warnings.append(f"Photo '{url}' validation failed, skipping vision extraction for this file.")

        for url in report.video_urls:
            ext = "." + url.split(".")[-1].lower() if "." in url else ""
            is_valid = ext in valid_video_exts or url.startswith("data:video/") or url.startswith("http")
            validations.append(MediaValidation(
                media_url=url,
                media_type="video",
                is_valid=is_valid,
                error_message=None if is_valid else f"Unsupported video extension '{ext}'"
            ))

        if report.voice_url:
            url = report.voice_url
            ext = "." + url.split(".")[-1].lower() if "." in url else ""
            is_valid = ext in valid_audio_exts or url.startswith("data:audio/") or url.startswith("http")
            validations.append(MediaValidation(
                media_url=url,
                media_type="voice",
                is_valid=is_valid,
                error_message=None if is_valid else f"Unsupported audio extension '{ext}'"
            ))

        return validations
