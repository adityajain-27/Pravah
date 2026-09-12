from PIL import Image, UnidentifiedImageError
from math import radians, sin, cos, asin, sqrt
def distance_m(a,b):
 if not a or not b: return None
 la1,lo1,la2,lo2=map(radians,[a[0],a[1],b[0],b[1]]); return 6371000*2*asin(sqrt(sin((la2-la1)/2)**2+cos(la1)*cos(la2)*sin((lo2-lo1)/2)**2))
def extract(image_path, submitted):
 out={"available":False,"coordinates":None,"timestamp":None,"submitted_gps":submitted,"distance_m":None,"geo_consistency":None,"potential_geo_conflict":False,"provenance":"unavailable"}
 if not image_path: return out
 try:
  with Image.open(image_path) as image:
   exif=image.getexif(); out['available']=bool(exif)
   if not exif:return out
   out['timestamp']=exif.get(36867) or exif.get(306); out['provenance']='image_exif'
   gps=exif.get_ifd(34853) if 34853 in exif else None
   if not (gps and 2 in gps and 4 in gps):return out
   def conv(v): return float(v[0])+float(v[1])/60+float(v[2])/3600
   p=(conv(gps[2])*(-1 if str(gps.get(1,'N')).upper().startswith('S') else 1),conv(gps[4])*(-1 if str(gps.get(3,'E')).upper().startswith('W') else 1))
   if not (-90 <= p[0] <= 90 and -180 <= p[1] <= 180):out['error']='invalid_exif_coordinates'; return out
   out['coordinates']=p; d=distance_m(submitted,p); out['distance_m']=d; out['geo_consistency']=None if d is None else max(0,1-d/2000); out['potential_geo_conflict']=bool(d and d>500)
 except (UnidentifiedImageError,OSError,ValueError,TypeError,ZeroDivisionError):
  # Do not expose local paths or malformed metadata through the API response.
  out['error']='image_metadata_unavailable'
 return out
