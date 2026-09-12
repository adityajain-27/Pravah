from shapely.geometry import Point
from shapely.ops import transform
from pyproj import Transformer
from field_report_processor.app.config import METRIC_CRS
TO_METRIC=Transformer.from_crs('EPSG:4326',METRIC_CRS,always_xy=True).transform
TO_WGS84=Transformer.from_crs(METRIC_CRS,'EPSG:4326',always_xy=True).transform
def point(lat,lon):return Point(lon,lat)
def buffer_m(p, meters):
 return transform(TO_WGS84,transform(TO_METRIC,p).buffer(meters))
