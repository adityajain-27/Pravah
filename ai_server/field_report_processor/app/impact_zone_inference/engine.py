from shapely.geometry import mapping
from .incident_aware_radius import base_radius
from .adaptive_buffering import radius
from .confidence_aware_expansion import adjust
from .spatial_evidence_fusion import point, buffer_m
from .multi_location_region_merge import merge
from field_report_processor.app.config import DEFAULT_COLD_START_RADIUS_M, DEFAULT_FLOOD_COLD_START_RADIUS_M, TRUSTED_OFFICER_GEO_RELIABILITY, DEFAULT_GEO_RELIABILITY
def run(report,multi,spatial):
 coords=[]
 if report.latitude is not None:coords.append((report.latitude,report.longitude))
 coords += [tuple(x['coordinates']) for x in multi['locations'] if x.get('coordinates')]
 coords += [(x['latitude'],x['longitude']) for x in spatial['supporting_reports']]
 for location in [multi['geo_evidence'].get('coordinates')]:
  if location:coords.append(tuple(location))
 confidence=multi['incident']['final_confidence']; agreement=spatial['agreement_score']; conflict=spatial['conflict_score']; incident=multi['incident']['final_incident']; base=base_radius(incident); spreads=[x.get('spatial_spread_m',0) for x in spatial['clusters'] if report.report_id in x.get('contributing_reports',[])]; spread=max(spreads,default=0); raw,detail=radius(base,report.gps_accuracy_meters,confidence,agreement,spread,len(spatial['supporting_reports'])); cold_start=not spatial['supporting_reports']; minimum=DEFAULT_FLOOD_COLD_START_RADIUS_M if incident=='FLOOD' else DEFAULT_COLD_START_RADIUS_M; raw=max(raw,minimum) if cold_start else raw; final,factor=adjust(raw,confidence,agreement,conflict)
 if not coords:return {'geometry':None,'confidence':0,'radius_information':{**detail,'final_radius_m':final,'reason':'no coordinates available'},'contributing_reports':[report.report_id]}
 geometry=merge([buffer_m(point(*p),final) for p in coords]); zconfidence=max(0,min(1,(confidence*.65+agreement*.25+spatial['freshness_score']*.1)*(1-conflict*.4)))
 trusted=str(report.metadata.get('reporter_role',report.metadata.get('source_type',''))).upper() in {'TRUSTED_OFFICER','OFFICIAL'}; geo_reliability=TRUSTED_OFFICER_GEO_RELIABILITY if trusted else DEFAULT_GEO_RELIABILITY; zconfidence=max(0,min(1,zconfidence*geo_reliability))
 return {'geometry':mapping(geometry),'confidence':zconfidence,'spatial_extent_m':final,'spatial_uncertainty_m':(report.gps_accuracy_meters or 30)+spread,'source_trust':{'geo_reliability':geo_reliability,'policy':'trusted officer remains high-reliability but GPS/EXIF conflicts are preserved; never absolute certainty'},'radius_information':{**detail,'cluster_spread_m':spread,'cold_start_minimum_applied':cold_start,'cold_start_minimum_radius_m':minimum if cold_start else None,'confidence_expansion_factor':factor,'final_radius_m':final,'explanation':'base radius adjusted for GPS uncertainty, DBSCAN cluster spread, evidence support and disagreement; confidence is distinct from extent'},'contributing_reports':[report.report_id]+[x['report_id'] for x in spatial['supporting_reports']]}
