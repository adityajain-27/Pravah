from shapely.geometry import Point
def build(report,spatial,zone,segments):
 features=[]
 if report.latitude is not None:features.append({'type':'Feature','properties':{'layer':'raw_field_evidence','report_id':report.report_id},'geometry':Point(report.longitude,report.latitude).__geo_interface__})
 for key,layer in [('supporting_reports','supporting_evidence'),('conflicting_reports','conflicting_evidence')]:
  for r in spatial[key]:features.append({'type':'Feature','properties':{'layer':layer,'report_id':r['report_id'],'agreement':r['agreement'],'conflict':r['conflict']},'geometry':Point(r['longitude'],r['latitude']).__geo_interface__})
 if zone['geometry']:features.append({'type':'Feature','properties':{'layer':'impact_zone','confidence':zone['confidence']},'geometry':zone['geometry']})
 for s in segments:features.append({'type':'Feature','properties':{'layer':'road_segment_impact',**{k:v for k,v in s.items() if k!='geometry'}},'geometry':s['geometry']})
 return {'type':'FeatureCollection','features':features}
