from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field, model_validator


class FieldReportCreate(BaseModel):
    report_id: str = Field(min_length=1, max_length=100)
    text: str | None = None
    image_path: str | None = None
    image_url: str | None = None
    location: Any | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    gps_accuracy_meters: float | None = Field(default=None, gt=0)
    timestamp: datetime | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="before")
    @classmethod
    def normalise_client_input(cls, value):
        if not isinstance(value, dict):
            return value
        value = dict(value)
        location = value.get("location")
        if location and value.get("latitude") is None:
            if isinstance(location, dict):
                value["latitude"] = location.get("latitude", location.get("lat"))
                value["longitude"] = location.get("longitude", location.get("lon", location.get("lng")))
            elif isinstance(location, (list, tuple)) and len(location) == 2:
                value["latitude"], value["longitude"] = location
        return value

    @model_validator(mode="after")
    def has_evidence(self):
        if not any([self.text, self.image_path, self.image_url, self.latitude is not None, self.metadata]):
            raise ValueError("at least one evidence modality is required")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude and longitude must be provided together")
        return self
