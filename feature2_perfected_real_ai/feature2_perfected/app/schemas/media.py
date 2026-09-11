from datetime import datetime
from typing import Optional
from pydantic import BaseModel


class MediaUploadResponse(BaseModel):
    """Response after successfully uploading a media file."""
    media_id: str
    original_filename: str
    mime_type: str
    file_size: int
    media_type: str   # photo | video | voice
    upload_timestamp: datetime
    processing_status: str = "PENDING"
    message: str = "File uploaded successfully"
