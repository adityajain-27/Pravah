from sklearn.cluster import DBSCAN
import numpy as np
from field_report_processor.app.config import DBSCAN_EPS_METERS, DBSCAN_MIN_SAMPLES
from field_report_processor.app.multimodal_understanding.exif_geotag_intelligence import distance_m
def cluster(reports, eps_m=DBSCAN_EPS_METERS):
 reports=[r for r in reports if r.get('latitude') is not None and r.get('longitude') is not None]
 if not reports:return []
 coords=np.radians(np.array([[r['latitude'],r['longitude']] for r in reports])); labels=DBSCAN(eps=eps_m/6_371_000, min_samples=DBSCAN_MIN_SAMPLES, metric='haversine').fit_predict(coords)
 # Noise reports remain explicit singleton clusters so cold-start consumers have usable statistics.
 groups={}
 for index,label in enumerate(labels):groups.setdefault(f'NOISE-{index}' if label==-1 else f'CLUSTER-{label+1:03d}',[]).append(reports[index])
 output=[]
 for cluster_id,members in groups.items():
  centroid=(sum(x['latitude'] for x in members)/len(members),sum(x['longitude'] for x in members)/len(members)); spread=max(distance_m((x['latitude'],x['longitude']),centroid) for x in members); composition={x['incident']:sum(y['incident']==x['incident'] for y in members) for x in members}; dominant=max(composition,key=composition.get)
  output.append({'cluster_id':cluster_id,'report_ids':[x['report_id'] for x in members],'contributing_reports':[x['report_id'] for x in members],'centroid':{'latitude':centroid[0],'longitude':centroid[1]},'spatial_spread_meters':spread,'spatial_spread_m':spread,'number_of_reports':len(members),'dominant_incident':dominant,'incident_composition':composition,'dominant_incident_composition':composition,'average_freshness':sum(x.get('freshness',1) for x in members)/len(members),'average_confidence':sum(x.get('confidence',1) for x in members)/len(members)})
 return output
