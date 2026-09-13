import os
import tempfile
from urllib.request import urlopen

from .exif_geotag_intelligence import extract as exif
from .vision_language_understanding import understand as vision
from .nlp_location_extraction import extract_locations
from .incident_understanding import understand as incident
from .severity_extraction import extract as severity

def run(report):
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
  geo = exif(image_reference, (report.latitude, report.longitude) if report.latitude is not None else None)
  vis = vision(image_reference)
  if download_error:
   vis["limitations"].append(f"image download failed: {download_error}")
  return {
   "incident": incident(report.text, vis, report.metadata),
   "severity": severity(report.text, report.metadata),
   "locations": extract_locations(report.text),
   "vision_evidence": vis,
   "geo_evidence": geo,
  }
 finally:
  if temporary_path:
   try:
    os.unlink(temporary_path)
   except OSError:
    pass
