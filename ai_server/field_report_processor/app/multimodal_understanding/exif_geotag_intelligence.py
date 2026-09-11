from PIL import Image, ExifTags
from math import radians, sin, cos, asin, sqrt
def distance_m(a,b):
 if not a or not b: return None
 la1,lo1,la2,lo2=map(radians,[a[0],a[1],b[0],b[1]]); return 6371000*2*asin(sqrt(sin((la2-la1)/2)**2+cos(la1)*cos(la2)*sin((lo2-lo1)/2)**2))
def extract(image_path, submitted):
 out={"available":False,"coordinates":None,"timestamp":None,"submitted_gps":submitted,"distance_m":None,"geo_consistency":None,"potential_geo_conflict":False,"provenance":"unavailable"}
 if not image_path: return out
 try:
  exif=Image.open(image_path).getexif(); data={ExifTags.TAGS.get(k,k):v for k,v in exif.items()}; gps=data.get('GPSInfo')
  # PIL GPS values vary; preserve EXIF even when no normalized coordinates are possible
  out['available']=bool(exif); out['timestamp']=data.get('DateTimeOriginal'); out['provenance']='image_exif'
  if gps and 2 in gps and 4 in gps:
   def conv(v): return float(v[0])+float(v[1])/60+float(v[2])/3600
   p=(conv(gps[2])*(-1 if gps.get(1)=='S' else 1),conv(gps[4])*(-1 if gps.get(3)=='W' else 1)); out['coordinates']=p
   d=distance_m(submitted,p); out['distance_m']=d; out['geo_consistency']=None if d is None else max(0,1-d/2000); out['potential_geo_conflict']=bool(d and d>500)
 except Exception as e: out['error']=str(e)
 return out
