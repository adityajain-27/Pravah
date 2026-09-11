"""
Tests for Media Upload API and Storage Provider (GAP 5)
"""
import io
import pytest
from app.media.storage import LocalStorageProvider, MediaValidationError


def test_storage_provider_upload(tmp_path):
    storage = LocalStorageProvider(base_path=str(tmp_path))
    dummy_image = b"\xFF\xD8\xFF\xE0\x00\x10JFIF" + b"\x00" * 100
    record = storage.store(dummy_image, "landslide.jpg", "image/jpeg")

    assert record.media_id.startswith("MEDIA-")
    assert record.media_type == "photo"
    assert record.file_size == len(dummy_image)
    assert storage.exists(record.media_id)


def test_media_upload_api_endpoint(client):
    file_content = b"Fake photo content for testing"
    files = {"file": ("test_photo.jpg", io.BytesIO(file_content), "image/jpeg")}
    res = client.post("/api/v1/media/upload", files=files)
    assert res.status_code == 201
    data = res.json()
    assert "media_id" in data
    assert data["media_type"] == "photo"

    # Query metadata
    meta_res = client.get(f"/api/v1/media/{data['media_id']}")
    assert meta_res.status_code == 200
    assert meta_res.json()["original_filename"] == "test_photo.jpg"
