"""Explainable validation confidence for the existing multimodal pipeline."""

import re


def _text_quality(text: str | None) -> float:
    tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    if len(tokens) < 3:
        return 0.2 if tokens else 0.0
    return min(1.0, 0.45 + min(len(tokens), 30) / 55)


def evaluate(report, multi: dict) -> dict:
    incident = multi["incident"]
    vision = multi["vision_evidence"]
    geo = multi["geo_evidence"]
    has_image = bool(report.image_path or report.image_url)
    has_text = bool((report.text or "").strip())
    has_location = report.latitude is not None and report.longitude is not None
    text_prediction = incident["individual_modality_predictions"].get("text")
    vision_prediction = incident["individual_modality_predictions"].get("vision")

    # A visual candidate only counts when the image was actually read and it
    # has incident-specific evidence. A supplied-but-unanalysed URL is not
    # evidence, so it earns no image confirmation.
    image_quality = vision.get("confidence", 0.0) if vision.get("available") else 0.0
    if vision.get("probable_incident") == "OTHER":
        image_quality = min(image_quality, 0.2)

    if has_text and has_image and text_prediction is not None and vision_prediction is not None:
        contradiction = bool(incident.get("conflicting_modalities"))
        consistency = 0.2 if contradiction else 1.0
        consistency_reason = "text and image classify different incident types" if contradiction else "text and image support the selected incident type"
    elif has_text or has_image:
        consistency = 0.5
        consistency_reason = "only one evidence modality provided usable incident evidence"
    else:
        consistency = 0.0
        consistency_reason = "no usable text or image evidence"

    location_quality = 0.0
    if has_location:
        location_quality = 1.0
    if geo.get("coordinates"):
        location_quality = 1.0 if not geo.get("potential_geo_conflict") else 0.25

    contributions = {
        "payload_validity": 0.20,
        "text_extraction": 0.20 * _text_quality(report.text) if has_text else 0.0,
        "image_extraction": 0.20 * image_quality if has_image else 0.0,
        "location_validity": 0.15 * location_quality,
        "text_image_consistency": 0.15 * consistency,
        "classification_confidence": 0.10 * float(incident.get("final_confidence", 0.0)),
    }
    score = round(max(0.0, min(1.0, sum(contributions.values()))), 3)
    return {
        "score": score,
        "range": "0_to_1",
        "contributions": {key: round(value, 3) for key, value in contributions.items()},
        "signals": {
            "has_text": has_text,
            "has_image": has_image,
            "has_valid_location": bool(location_quality),
            "exif_coordinate_source": geo.get("provenance") == "image_exif" and bool(geo.get("coordinates")),
            "image_location_conflict": bool(geo.get("potential_geo_conflict")),
        },
        "text_image_consistency": {"score": consistency, "reason": consistency_reason},
    }
