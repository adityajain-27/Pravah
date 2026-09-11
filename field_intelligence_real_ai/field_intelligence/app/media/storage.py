"""
Media Storage Provider Architecture (GAP 5)
=============================================
Abstraction layer for media file storage.

Provider hierarchy:
  MediaStorageProvider (ABC)
    └── LocalStorageProvider    ← default, stores files on disk
    └── S3StorageProvider       ← future, object storage compatible

Upload flow:
  USER UPLOADS FILE
       ↓
  VALIDATE TYPE + SIZE
       ↓
  STORE FILE
       ↓
  GENERATE MEDIA ID
       ↓
  RETURN MediaRecord
"""
import os
import uuid
import hashlib
import logging
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Optional

from app.config import settings

logger = logging.getLogger("field_intelligence.media")

# ── Supported MIME types ───────────────────────────────────────────────────────
ALLOWED_IMAGE_MIMES = {
    "image/jpeg", "image/png", "image/webp", "image/gif"
}
ALLOWED_VIDEO_MIMES = {
    "video/mp4", "video/quicktime", "video/x-msvideo", "video/x-matroska",
    "video/webm", "video/mpeg"
}
ALLOWED_AUDIO_MIMES = {
    "audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/aac",
    "audio/ogg", "audio/webm", "audio/x-m4a"
}

EXTENSION_TO_MIME = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".png": "image/png", ".webp": "image/webp",
    ".mp4": "video/mp4", ".mov": "video/quicktime",
    ".avi": "video/x-msvideo", ".mkv": "video/x-matroska",
    ".webm": "video/webm", ".mpeg": "video/mpeg",
    ".mp3": "audio/mpeg", ".wav": "audio/wav",
    ".m4a": "audio/x-m4a", ".aac": "audio/aac",
    ".ogg": "audio/ogg",
}


class MediaRecord:
    """Metadata record for a stored media file."""

    def __init__(
        self,
        media_id: str,
        original_filename: str,
        mime_type: str,
        file_size: int,
        storage_path: str,
        media_type: str,
        upload_timestamp: Optional[datetime] = None,
    ):
        self.media_id = media_id
        self.original_filename = original_filename
        self.mime_type = mime_type
        self.file_size = file_size
        self.storage_path = storage_path
        self.media_type = media_type  # photo | video | voice
        self.upload_timestamp = upload_timestamp or datetime.now(timezone.utc)
        self.processing_status = "PENDING"

    def to_dict(self) -> dict:
        return {
            "media_id": self.media_id,
            "original_filename": self.original_filename,
            "mime_type": self.mime_type,
            "file_size": self.file_size,
            "storage_path": self.storage_path,
            "media_type": self.media_type,
            "upload_timestamp": self.upload_timestamp.isoformat(),
            "processing_status": self.processing_status,
        }


class MediaValidationError(Exception):
    pass


class MediaStorageProvider(ABC):
    """Abstract storage provider — swap LocalStorageProvider for S3StorageProvider."""

    @abstractmethod
    def store(self, file_bytes: bytes, filename: str, mime_type: str) -> MediaRecord:
        """Store file bytes and return a MediaRecord."""
        pass

    @abstractmethod
    def retrieve_path(self, media_id: str) -> Optional[str]:
        """Return local filesystem path for a stored media ID, if accessible."""
        pass

    @abstractmethod
    def exists(self, media_id: str) -> bool:
        pass

    def detect_media_type(self, mime_type: str) -> str:
        if mime_type in ALLOWED_IMAGE_MIMES:
            return "photo"
        elif mime_type in ALLOWED_VIDEO_MIMES:
            return "video"
        elif mime_type in ALLOWED_AUDIO_MIMES:
            return "voice"
        return "unknown"

    def validate(self, file_bytes: bytes, filename: str, mime_type: str) -> None:
        """
        Validates file before storage.
        Raises MediaValidationError on failure.
        """
        # Infer MIME from extension if not provided
        if not mime_type or mime_type == "application/octet-stream":
            ext = os.path.splitext(filename)[-1].lower()
            mime_type = EXTENSION_TO_MIME.get(ext, mime_type)

        media_type = self.detect_media_type(mime_type)
        if media_type == "unknown":
            raise MediaValidationError(
                f"Unsupported file type: '{mime_type}'. "
                f"Allowed: images (jpg/png/webp), video (mp4/mov/avi/mkv), audio (mp3/wav/m4a/aac/ogg)"
            )

        # Size validation
        size_mb = len(file_bytes) / (1024 * 1024)
        if media_type == "photo" and size_mb > settings.MAX_IMAGE_SIZE_MB:
            raise MediaValidationError(f"Image too large: {size_mb:.1f}MB (max {settings.MAX_IMAGE_SIZE_MB}MB)")
        elif media_type == "video" and size_mb > settings.MAX_VIDEO_SIZE_MB:
            raise MediaValidationError(f"Video too large: {size_mb:.1f}MB (max {settings.MAX_VIDEO_SIZE_MB}MB)")
        elif media_type == "voice" and size_mb > settings.MAX_AUDIO_SIZE_MB:
            raise MediaValidationError(f"Audio too large: {size_mb:.1f}MB (max {settings.MAX_AUDIO_SIZE_MB}MB)")


class LocalStorageProvider(MediaStorageProvider):
    """
    Stores media files on the local filesystem.

    File structure:
        {MEDIA_STORAGE_PATH}/
            photo/
                {media_id}_{safe_filename}
            video/
                ...
            voice/
                ...
    """

    def __init__(self, base_path: Optional[str] = None):
        self.base_path = base_path or settings.MEDIA_STORAGE_PATH
        for sub in ["photo", "video", "voice"]:
            os.makedirs(os.path.join(self.base_path, sub), exist_ok=True)

        self._index: dict = {}  # media_id -> MediaRecord (in-memory index)

    def store(self, file_bytes: bytes, filename: str, mime_type: str) -> MediaRecord:
        """Validate, store, and return MediaRecord."""
        # Infer MIME from extension if blank
        if not mime_type or mime_type == "application/octet-stream":
            ext = os.path.splitext(filename)[-1].lower()
            mime_type = EXTENSION_TO_MIME.get(ext, "application/octet-stream")

        self.validate(file_bytes, filename, mime_type)

        media_type = self.detect_media_type(mime_type)
        media_id = f"MEDIA-{uuid.uuid4().hex[:12].upper()}"

        # Safe filename
        safe_name = "".join(
            c if c.isalnum() or c in "._-" else "_"
            for c in filename
        )
        stored_filename = f"{media_id}_{safe_name}"
        dest_path = os.path.join(self.base_path, media_type, stored_filename)

        with open(dest_path, "wb") as f:
            f.write(file_bytes)

        record = MediaRecord(
            media_id=media_id,
            original_filename=filename,
            mime_type=mime_type,
            file_size=len(file_bytes),
            storage_path=dest_path,
            media_type=media_type,
        )
        self._index[media_id] = record

        logger.info(f"Stored {media_type} file '{filename}' as media_id={media_id} ({len(file_bytes)} bytes)")
        return record

    def retrieve_path(self, media_id: str) -> Optional[str]:
        record = self._index.get(media_id)
        return record.storage_path if record else None

    def exists(self, media_id: str) -> bool:
        return media_id in self._index

    def get_record(self, media_id: str) -> Optional[MediaRecord]:
        return self._index.get(media_id)


class S3StorageProvider(MediaStorageProvider):
    """
    Placeholder for S3-compatible object storage (future implementation).
    Falls back to LocalStorageProvider if boto3 is not configured.
    """

    def __init__(self):
        logger.warning("S3StorageProvider: boto3 not configured; falling back to LocalStorageProvider")
        self._fallback = LocalStorageProvider()

    def store(self, file_bytes: bytes, filename: str, mime_type: str) -> MediaRecord:
        return self._fallback.store(file_bytes, filename, mime_type)

    def retrieve_path(self, media_id: str) -> Optional[str]:
        return self._fallback.retrieve_path(media_id)

    def exists(self, media_id: str) -> bool:
        return self._fallback.exists(media_id)


# ── Singleton provider instance ────────────────────────────────────────────────
_storage_provider: Optional[MediaStorageProvider] = None


def get_storage_provider() -> MediaStorageProvider:
    """Returns the configured storage provider (singleton)."""
    global _storage_provider
    if _storage_provider is None:
        _storage_provider = LocalStorageProvider()
    return _storage_provider
