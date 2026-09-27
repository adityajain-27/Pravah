from __future__ import annotations
import os
import tempfile
import re
from urllib.request import urlopen
from functools import lru_cache
from math import radians, sin, cos, asin, sqrt
from PIL import Image, UnidentifiedImageError
from dataclasses import dataclass

"""Optional, local Qwen2.5-VL provider; no cloud API or paid service is used."""

MODEL_ID = os.getenv("QWEN_VL_MODEL_ID", "Qwen/Qwen2.5-VL-3B-Instruct")


@lru_cache(maxsize=1)
def _load_model():
    """Loads lazily so the core API still runs without GPU or vision dependencies."""
    from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration
    import torch

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32
    model = Qwen2_5_VLForConditionalGeneration.from_pretrained(
        MODEL_ID, torch_dtype=dtype, device_map="auto" if device == "cuda" else None
    )
    if device == "cpu":
        model.to(device)
    return model, AutoProcessor.from_pretrained(MODEL_ID), device


class Qwen25VLProvider:
    """Produces a real image caption and hazard assessment from a local Qwen model."""

    name = "QWEN2_5_VL_LOCAL"

    def available(self):
        try:
            import transformers, qwen_vl_utils  # noqa: F401

            return True
        except ImportError:
            return False

    def analyse(self, image_path: str):
        if not self.available():
            return None
        try:
            from qwen_vl_utils import process_vision_info

            model, processor, device = _load_model()
            messages = [
                {
                    "role": "user",
                    "content": [
                        {"type": "image", "image": image_path},
                        {
                            "type": "text",
                            "text": "Describe this field-report image. Identify visible landslide, flood, road damage, road blockage, bridge damage, debris, or obstruction. State uncertainty; do not invent location or facts not visible.",
                        },
                    ],
                }
            ]
            prompt = processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
            image_inputs, video_inputs = process_vision_info(messages)
            inputs = processor(
                text=[prompt], images=image_inputs, videos=video_inputs, padding=True, return_tensors="pt"
            ).to(device)
            generated = model.generate(**inputs, max_new_tokens=160)
            trimmed = [output[len(input_ids) :] for input_ids, output in zip(inputs.input_ids, generated)]
            caption = processor.batch_decode(
                trimmed, skip_special_tokens=True, clean_up_tokenization_spaces=False
            )[0].strip()
            upper = caption.upper()
            candidates = []
            for label, terms in {
                "LANDSLIDE": ["LANDSLIDE", "DEBRIS", "ROCKFALL"],
                "FLOOD": ["FLOOD", "WATERLOG", "INUNDAT"],
                "ROAD_DAMAGE": ["ROAD DAMAGE", "POTHOLE", "DAMAGED ROAD"],
                "ROAD_BLOCKAGE": ["BLOCKED", "OBSTRUCTION", "BLOCKAGE"],
                "BRIDGE_DAMAGE": ["BRIDGE DAMAGE", "DAMAGED BRIDGE"],
            }.items():
                if any(term in upper for term in terms):
                    candidates.append({"incident": label, "confidence": 0.72})
            if not candidates:
                candidates = [{"incident": "OTHER", "confidence": 0.35}]
            return {
                "available": True,
                "provider": self.name,
                "incident_candidates": candidates,
                "observations": [caption],
                "limitations": ["local generative model output should be reviewed for operational decisions"],
                "caption": caption,
                "caption_provenance": f"local model: {MODEL_ID}",
            }
        except Exception as exc:
            # Failing Qwen must not take down processing; the next local provider runs.
            return {
                "available": False,
                "provider": self.name,
                "incident_candidates": [],
                "observations": [],
                "limitations": [f"Qwen unavailable: {exc}"],
                "caption": "",
                "caption_provenance": "unavailable",
            }


"""Offline provider chain. The default clearly identifies heuristic CV limitations."""


def result(available, provider, candidates, observations, limitations):
    return {
        "available": available,
        "provider": provider,
        "incident_candidates": candidates,
        "observations": observations,
        "limitations": limitations,
    }


class OptionalLocalVLMProvider(Qwen25VLProvider):
    """Backward-compatible name for the real optional local Qwen2.5-VL provider."""


class ClassicalCVProvider:
    def analyse(self, image_path):
        try:
            pixels = list(Image.open(image_path).convert("RGB").resize((128, 128)).getdata())
            brown = sum(1 for r, g, b in pixels if r > b * 1.25 and g > b * 1.05) / len(pixels)
            blue = sum(1 for r, g, b in pixels if b > r * 1.15 and b > g * 1.05) / len(pixels)
            limitation = ["colour statistics are not semantic vision-language inference"]
            if brown > 0.18:
                return result(
                    True,
                    "CLASSICAL_CV_HEURISTIC",
                    [{"incident": "LANDSLIDE", "confidence": round(min(0.72, 0.35 + brown * 1.4), 3)}],
                    ["earth-toned debris-like regions detected"],
                    limitation,
                )
            if blue > 0.22:
                return result(
                    True,
                    "CLASSICAL_CV_HEURISTIC",
                    [{"incident": "FLOOD", "confidence": round(min(0.68, 0.3 + blue * 1.3), 3)}],
                    ["water-toned regions detected"],
                    limitation,
                )
            return result(
                True,
                "CLASSICAL_CV_HEURISTIC",
                [{"incident": "OTHER", "confidence": 0.2}],
                ["image analysed; no high-specificity pattern detected"],
                limitation,
            )
        except Exception as exc:
            return result(False, "CLASSICAL_CV_HEURISTIC", [], [], [str(exc)])


def _vision(image_path, providers=None):
    contract = result(False, "UNAVAILABLE", [], [], ["no image supplied"])
    if image_path:
        for provider in providers or [OptionalLocalVLMProvider(), ClassicalCVProvider()]:
            possible = provider.analyse(image_path)
            if possible is not None and possible.get("available", False):
                contract = possible
                break
    top = max(
        contract["incident_candidates"],
        key=lambda x: x["confidence"],
        default={"incident": "OTHER", "confidence": 0.0},
    )
    caption = contract.get("caption") or (
        "No image was supplied."
        if not contract["available"]
        else f"{top['incident'].replace('_', ' ').title()} candidate; "
        + ("; ".join(contract["observations"]) or "no detailed visual observation")
    )
    provenance = contract.get("caption_provenance") or (
        "deterministic visual-evidence summary" if contract["available"] else "unavailable"
    )
    return {
        **contract,
        "probable_incident": top["incident"],
        "confidence": top["confidence"],
        "evidence_provenance": contract["provider"],
        "caption": caption,
        "caption_provenance": provenance,
    }


def distance_m(a, b):
    if not a or not b:
        return None
    la1, lo1, la2, lo2 = map(radians, [a[0], a[1], b[0], b[1]])
    return (
        6371000 * 2 * asin(sqrt(sin((la2 - la1) / 2) ** 2 + cos(la1) * cos(la2) * sin((lo2 - lo1) / 2) ** 2))
    )


def _exif(image_path, submitted):
    out = {
        "available": False,
        "coordinates": None,
        "timestamp": None,
        "submitted_gps": submitted,
        "distance_m": None,
        "geo_consistency": None,
        "potential_geo_conflict": False,
        "provenance": "unavailable",
    }
    if not image_path:
        return out
    try:
        with Image.open(image_path) as image:
            exif = image.getexif()
            out["available"] = bool(exif)
            if not exif:
                return out
            out["timestamp"] = exif.get(36867) or exif.get(306)
            out["provenance"] = "image_exif"
            gps = exif.get_ifd(34853) if 34853 in exif else None
            if not (gps and 2 in gps and 4 in gps):
                return out

            def conv(v):
                return float(v[0]) + float(v[1]) / 60 + float(v[2]) / 3600

            p = (
                conv(gps[2]) * (-1 if str(gps.get(1, "N")).upper().startswith("S") else 1),
                conv(gps[4]) * (-1 if str(gps.get(3, "E")).upper().startswith("W") else 1),
            )
            if not (-90 <= p[0] <= 90 and -180 <= p[1] <= 180):
                out["error"] = "invalid_exif_coordinates"
                return out
            out["coordinates"] = p
            d = distance_m(submitted, p)
            out["distance_m"] = d
            out["geo_consistency"] = None if d is None else max(0, 1 - d / 2000)
            out["potential_geo_conflict"] = bool(d and d > 500)
    except (UnidentifiedImageError, OSError, ValueError, TypeError, ZeroDivisionError):
        # Do not expose local paths or malformed metadata through the API response.
        out["error"] = "image_metadata_unavailable"
    return out


"""Offline provider-based location intelligence; optional NLP providers can be injected."""
GAZETTEER = {
    "bomdila": ("Bomdila", "TOWN", 27.2648, 92.4247),
    "itanagar": ("Itanagar", "TOWN", 27.0844, 93.6053),
    "tawang": ("Tawang", "TOWN", 27.5861, 91.8594),
    "west kameng": ("West Kameng", "DISTRICT", None, None),
}


def location(raw, normalized, category, confidence, coords=None, provider="rule_gazetteer"):
    lat, lon = coords or (None, None)
    return {
        "raw_text": raw,
        "normalized_name": normalized,
        "category": category,
        "latitude": lat,
        "longitude": lon,
        "confidence": confidence,
        "original_text": raw,
        "normalized_location": normalized,
        "location_category": category.replace("_", " ").title(),
        "coordinates": coords,
        "extraction_confidence": confidence,
        "provider": provider,
    }


@dataclass
class RuleGazetteerProvider:
    def extract(self, text):
        out = []
        for match in re.finditer(r"\b(?:NH|SH)[ -]?\d+[A-Z]?\b", text, re.I):
            raw = match.group()
            prefix = re.match(r"[A-Za-z]+", raw).group().upper()
            out.append(
                location(
                    raw,
                    re.sub(r"\s+", "-", raw.upper()),
                    "NATIONAL_HIGHWAY" if prefix == "NH" else "STATE_HIGHWAY",
                    0.98,
                )
            )
        for name, (normalized, category, lat, lon) in GAZETTEER.items():
            match = re.search(r"\b" + re.escape(name) + r"\b", text, re.I)
            if match:
                out.append(
                    location(
                        match.group(), normalized, category, 0.94, (lat, lon) if lat is not None else None
                    )
                )
        return out


@dataclass
class OptionalAdvancedNLPProvider:
    def extract(self, text):
        return []


def extract_corridor_spec(text: str | None, metadata: dict | None = None) -> dict | None:
    """
    Extract Type A corridor reference and boundary landmarks purely from report text
    (with metadata as optional fallback).
    
    Understands:
      - 'between <Landmark A> and/to <Landmark B>'
      - 'from <Landmark A> to <Landmark B>'
      - 'near <Landmark A> on NH-13'
      - 'NH-13, NH 13, National Highway 13, SH-4, State Highway 4'
    """
    meta = metadata or {}
    t = text or ""

    hw_ref = meta.get("highway_ref") or meta.get("road_ref") or meta.get("highway")
    if not hw_ref and t:
        # Match 'NH-13', 'NH 13', 'National Highway 13', 'SH-4'
        hw_match = re.search(r"\b(?:National\s+Highway|State\s+Highway|(?:NH|SH))[ -]?(\d+[A-Z]?)\b", t, re.I)
        if hw_match:
            prefix = "SH" if re.search(r"\b(?:State\s+Highway|SH)\b", hw_match.group(0), re.I) else "NH"
            hw_ref = f"{prefix}-{hw_match.group(1).upper()}"

    lm_a = meta.get("from_landmark") or meta.get("landmark_a")
    lm_b = meta.get("to_landmark") or meta.get("landmark_b")

    if not (lm_a and lm_b) and t:
        # Pattern 1: 'between <A> and/to <B>'
        between_match = re.search(
            r"between\s+([A-Za-z0-9\s'-]+?)\s+(?:and|to)\s+([A-Za-z0-9\s'-]+?)(?:[.,;]|\s+on|\s+along|$)", t, re.I
        )
        if between_match:
            lm_a = lm_a or between_match.group(1).strip()
            lm_b = lm_b or between_match.group(2).strip()

        # Pattern 2: 'from <A> to <B>'
        if not (lm_a and lm_b):
            from_to_match = re.search(
                r"from\s+([A-Za-z0-9\s'-]+?)\s+(?:to|towards)\s+([A-Za-z0-9\s'-]+?)(?:[.,;]|\s+on|\s+along|$)", t, re.I
            )
            if from_to_match:
                lm_a = lm_a or from_to_match.group(1).strip()
                lm_b = lm_b or from_to_match.group(2).strip()

        # Pattern 3: single landmark 'near <A>' or 'outside <A>' or 'around <A>'
        if not lm_a:
            near_match = re.search(
                r"(?:near|outside|around|past|towards)\s+([A-Za-z0-9\s'-]+?)(?:[.,;]|\s+on|\s+along|$)", t, re.I
            )
            if near_match:
                lm_a = near_match.group(1).strip()

    if hw_ref or (lm_a and lm_b):
        return {
            "highway_ref": hw_ref,
            "landmark_a": lm_a,
            "landmark_b": lm_b,
        }
    return None


def _locations(text, providers=None):
    if not text:
        return []
    found = []
    seen = set()
    for provider in providers or [RuleGazetteerProvider(), OptionalAdvancedNLPProvider()]:
        for entry in provider.extract(text):
            key = (entry["normalized_name"].lower(), entry["category"])
            if key not in seen:
                found.append(entry)
                seen.add(key)

    # Also include landmarks extracted from corridor patterns (between A and B, near A)
    spec = extract_corridor_spec(text)
    if spec:
        for lm in [spec.get("landmark_a"), spec.get("landmark_b")]:
            if lm and len(lm) > 2 and (lm.lower(), "LANDMARK") not in seen:
                found.append(location(lm, lm.title(), "LANDMARK", 0.90))
                seen.add((lm.lower(), "LANDMARK"))
    return found


CLASSES = ["LANDSLIDE", "FLOOD", "ROAD_DAMAGE", "ROAD_BLOCKAGE", "BRIDGE_DAMAGE", "TRAFFIC_DISRUPTION"]
KEYWORDS = {
    "LANDSLIDE": ["landslide", "debris", "rockfall", "slope failure", "boulder"],
    "FLOOD": ["flood", "waterlogged", "inundat", "overflow", "submerged"],
    "ROAD_DAMAGE": ["pothole", "road damage", "collapse", "washed out", "crack"],
    "ROAD_BLOCKAGE": ["blocked", "blockage", "obstruction", "impassable", "fallen tree"],
    "BRIDGE_DAMAGE": ["bridge", "culvert", "span damage"],
    "TRAFFIC_DISRUPTION": ["traffic", "stranded", "congestion", "gridlock", "jam"],
}


def text_signal(text, label, phrases):
    tokens = re.findall(r"[a-z]+", text.lower())
    joined = " ".join(tokens)
    hits = 0
    for phrase in phrases:
        words = phrase.split()
        # Phrase matching catches multi-word evidence; prefix matching handles
        # normal inflection (inundated/inundation) without relying on exact text.
        if phrase in joined or any(any(token.startswith(word[:5]) for token in tokens) for word in words):
            hits += 1
    return min(1, hits * 0.42)


def _incident(text, vision, metadata):
    evidence = {x: [] for x in CLASSES}
    lower = (text or "").lower()
    items = []
    for label, words in KEYWORDS.items():
        conf = text_signal(lower, label, words)
        if conf:
            evidence[label].append(("TEXT", conf, 0.80))
            items.append(("TEXT", label, conf))
    for candidate in vision.get("incident_candidates", []):
        if candidate["incident"] in evidence:
            evidence[candidate["incident"]].append(("VISION", candidate["confidence"], 0.55))
            items.append(("VISION", candidate["incident"], candidate["confidence"]))
    selected = (metadata or {}).get("incident_type", "").upper()
    if selected in evidence:
        evidence[selected].append(("FIELD_METADATA", 0.85, 0.95))
        items.append(("FIELD_METADATA", selected, 0.85))
    fused = {
        label: sum(conf * reliability for _, conf, reliability in values)
        / sum(reliability for *_, reliability in values)
        for label, values in evidence.items()
        if values
    }
    inc = max(fused, key=fused.get) if fused else "OTHER"
    confidence = round(fused.get(inc, 0), 3)
    supporting = [source for source, label, _ in items if label == inc]
    conflicts = [source for source, label, conf in items if label != inc and conf >= 0.45]
    unavailable = []
    if not text:
        unavailable.append("TEXT")
    if not vision.get("available"):
        unavailable.append("VISION")
    if selected not in CLASSES:
        unavailable.append("FIELD_METADATA")
    return {
        "individual_modality_predictions": {
            "text": max((x[2] for x in items if x[0] == "TEXT"), default=None),
            "vision": max((x[2] for x in items if x[0] == "VISION"), default=None),
            "field_metadata": 0.85 if selected in CLASSES else None,
        },
        "final_incident": inc,
        "final_confidence": confidence,
        "confidence": confidence,
        "contributing_evidence": [x.lower() for x in supporting],
        "supporting_modalities": list(dict.fromkeys(supporting)),
        "conflicting_modalities": list(dict.fromkeys(conflicts)),
        "unavailable_modalities": unavailable,
        "fusion_explanation": [f"{source.lower()} supports {inc}" for source in dict.fromkeys(supporting)]
        or ["no incident-specific evidence available"],
    }


def _severity(text, metadata):
    s = (text or "").lower()
    terms = {
        "CRITICAL": ["emergency access unavailable", "major collapse", "vehicles stranded"],
        "HIGH": ["completely blocked", "complete blockage"],
        "MODERATE": ["partially blocked", "restricted", "damage"],
        "LOW": ["slowly", "minor"],
    }
    for level, words in terms.items():
        hit = [w for w in words if w in s]
        if hit:
            return {
                "severity": level,
                "confidence": 0.82,
                "evidence": hit,
                "explanation": "severity language in report",
            }
    choice = (metadata or {}).get("severity", "").upper()
    return {
        "severity": choice if choice in terms else "UNKNOWN",
        "confidence": 0.75 if choice in terms else 0.0,
        "evidence": ["field metadata"] if choice in terms else [],
        "explanation": "field-selected severity" if choice in terms else "no severity evidence",
    }


"""Explainable validation confidence for the existing multimodal pipeline."""


def _text_quality(text: str | None) -> float:
    tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    if len(tokens) < 3:
        return 0.2 if tokens else 0.0
    return min(1.0, 0.45 + min(len(tokens), 30) / 55)


def evaluate_quality(report, multi: dict, r_u: float = 0.5) -> dict:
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
        consistency_reason = (
            "text and image classify different incident types"
            if contradiction
            else "text and image support the selected incident type"
        )
    elif has_text or has_image:
        consistency = 0.5
        consistency_reason = "only one evidence modality provided usable incident evidence"
    else:
        consistency = 0.0
        consistency_reason = "no usable text or image evidence"

    base_location_quality = 0.0
    if has_location:
        base_location_quality = 1.0
    if geo.get("coordinates"):
        base_location_quality = 1.0 if not geo.get("potential_geo_conflict") else 0.25

    geo_reliability_prior = 0.7 + 0.3 * r_u
    location_quality = base_location_quality * geo_reliability_prior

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


def run_multimodal(report):
    image_reference = report.image_path
    temporary_path = None
    if not image_reference and report.image_url:
        try:
            with urlopen(report.image_url, timeout=20) as response:
                contents = response.read()
            with tempfile.NamedTemporaryFile(delete=False, suffix=".jpg") as image_file:
                image_file.write(contents)
                temporary_path = image_file.name
            image_reference = temporary_path
        except Exception as exc:
            image_reference = None
            download_error = str(exc)
    else:
        download_error = None

    try:
        geo = _exif(
            image_reference, (report.latitude, report.longitude) if report.latitude is not None else None
        )
        vis = _vision(image_reference)
        if download_error:
            vis["limitations"].append(f"image download failed: {download_error}")
        return {
            "incident": _incident(report.text, vis, report.metadata),
            "severity": _severity(report.text, report.metadata),
            "locations": _locations(report.text),
            "corridor_spec": extract_corridor_spec(report.text, report.metadata),
            "vision_evidence": vis,
            "geo_evidence": geo,
        }
    finally:
        if temporary_path:
            try:
                os.unlink(temporary_path)
            except OSError:
                pass
