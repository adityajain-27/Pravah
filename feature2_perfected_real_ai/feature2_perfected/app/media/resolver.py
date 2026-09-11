"""
Media Resolver Service (Phase 1)
==================================
Resolves media_id references, relative media paths, or file URLs to actual local
filesystem paths for consumption by real AI models (Vision, Video, STT).
"""
import os
import logging
from typing import Optional
from sqlalchemy.orm import Session

from app.config import settings
from app.models.db_models import DBMediaFile
from app.media.storage import get_storage_provider

logger = logging.getLogger("field_intelligence.media_resolver")


class MediaResolver:
    """
    Service that resolves any media identifier to an absolute local file path.
    """

    @classmethod
    def resolve_to_path(cls, media_ref: Optional[str], db: Optional[Session] = None) -> Optional[str]:
        """
        Resolves media_ref (media_id, relative path, or file URL) to absolute filesystem path.
        Returns None if file cannot be located.
        """
        if not media_ref or not media_ref.strip():
            return None

        clean_ref = media_ref.strip()

        # 1. Direct absolute file path check
        if os.path.isabs(clean_ref) and os.path.exists(clean_ref):
            return clean_ref

        # 2. Check via MediaStorageProvider in-memory index
        storage = get_storage_provider()
        path = storage.retrieve_path(clean_ref)
        if path and os.path.exists(path):
            return path

        # 3. DB lookup if media_id provided and db session available
        if db and clean_ref.startswith("MEDIA-"):
            db_media = db.query(DBMediaFile).filter(DBMediaFile.media_id == clean_ref).first()
            if db_media and db_media.storage_path and os.path.exists(db_media.storage_path):
                return db_media.storage_path

        # 4. Check relative to MEDIA_STORAGE_PATH or project root
        candidates = [
            os.path.join(settings.MEDIA_STORAGE_PATH, clean_ref.lstrip("/")),
            os.path.join(settings.MEDIA_STORAGE_PATH, "photo", os.path.basename(clean_ref)),
            os.path.join(settings.MEDIA_STORAGE_PATH, "video", os.path.basename(clean_ref)),
            os.path.join(settings.MEDIA_STORAGE_PATH, "voice", os.path.basename(clean_ref)),
            os.path.abspath(clean_ref.lstrip("/")),
        ]

        for cand in candidates:
            if os.path.exists(cand) and os.path.isfile(cand):
                return os.path.abspath(cand)

        logger.debug(f"MediaResolver could not resolve file path for: '{media_ref}'")
        return None
