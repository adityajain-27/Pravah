"""
Media Upload API (GAP 5)
=========================
Endpoints for uploading actual photo, video, and voice files.

Upload flow:
  POST /media/upload
    multipart/form-data: file + optional report_id
       ↓
  Validate type (photo/video/voice) + size
       ↓
  Store via MediaStorageProvider
       ↓
  Persist metadata in DB
       ↓
  Return media_id for reference in field reports
"""
import json
import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy.orm import Session

from app.repositories.database import get_db
from app.media.storage import get_storage_provider, MediaValidationError
from app.models.db_models import DBMediaFile
from app.schemas.media import MediaUploadResponse

logger = logging.getLogger("field_intelligence.media_api")

router = APIRouter(prefix="/media", tags=["Media Upload"])


@router.post(
    "/upload",
    status_code=status.HTTP_201_CREATED,
    response_model=MediaUploadResponse,
    summary="Upload a media file (photo, video, or voice recording)",
    description="""
Upload a media file for a field report. Returns a `media_id` that can be referenced
in field report submissions.

**Supported formats:**
- Photo: JPEG, PNG, WebP
- Video: MP4, MOV, AVI, MKV, WebM
- Audio: MP3, WAV, M4A, AAC, OGG

**Size limits:** Photo 10MB | Video 100MB | Audio 20MB
    """,
)
async def upload_media(
    file: UploadFile = File(..., description="The media file to upload"),
    report_id: Optional[str] = Form(None, description="Associate with a report ID (optional)"),
    db: Session = Depends(get_db),
) -> MediaUploadResponse:
    """Upload a single media file and return its media_id."""
    file_bytes = await file.read()
    filename = file.filename or "upload"
    mime_type = file.content_type or "application/octet-stream"

    storage = get_storage_provider()

    try:
        record = storage.store(file_bytes, filename, mime_type)
    except MediaValidationError as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(e)
        )
    except Exception as e:
        logger.exception(f"Storage error for '{filename}': {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to store media file: {str(e)}"
        )

    # Persist metadata in database
    db_media = DBMediaFile(
        media_id=record.media_id,
        report_id=report_id,
        original_filename=record.original_filename,
        mime_type=record.mime_type,
        file_size=record.file_size,
        storage_path=record.storage_path,
        media_type=record.media_type,
        upload_timestamp=record.upload_timestamp,
        processing_status="PENDING",
        processing_result_json="{}",
    )
    db.add(db_media)
    db.commit()

    return MediaUploadResponse(
        media_id=record.media_id,
        original_filename=record.original_filename,
        mime_type=record.mime_type,
        file_size=record.file_size,
        media_type=record.media_type,
        upload_timestamp=record.upload_timestamp,
        processing_status="PENDING",
        message=f"File '{filename}' uploaded successfully as {record.media_type}",
    )


@router.get(
    "/{media_id}",
    summary="Get media file metadata",
    description="Returns metadata for a previously uploaded media file.",
)
def get_media_metadata(media_id: str, db: Session = Depends(get_db)):
    """Retrieve metadata for a stored media file."""
    db_media = db.query(DBMediaFile).filter(DBMediaFile.media_id == media_id).first()
    if not db_media:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Media file '{media_id}' not found."
        )
    return {
        "media_id": db_media.media_id,
        "report_id": db_media.report_id,
        "original_filename": db_media.original_filename,
        "mime_type": db_media.mime_type,
        "file_size": db_media.file_size,
        "media_type": db_media.media_type,
        "upload_timestamp": db_media.upload_timestamp,
        "processing_status": db_media.processing_status,
    }
