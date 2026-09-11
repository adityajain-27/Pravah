from .exif_geotag_intelligence import extract as exif
from .vision_language_understanding import understand as vision
from .nlp_location_extraction import extract_locations
from .incident_understanding import understand as incident
from .severity_extraction import extract as severity
def run(report):
 image_reference=report.image_path or report.image_url
 geo=exif(image_reference,(report.latitude,report.longitude) if report.latitude is not None else None); vis=vision(image_reference)
 if report.image_url and not report.image_path:
  vis['limitations'].append('image_url is accepted but must be downloaded by the trusted ingestion service before local image analysis')
 return {'incident':incident(report.text,vis,report.metadata),'severity':severity(report.text,report.metadata),'locations':extract_locations(report.text),'vision_evidence':vis,'geo_evidence':geo}
