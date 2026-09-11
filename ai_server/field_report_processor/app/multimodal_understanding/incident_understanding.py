import re
CLASSES=['LANDSLIDE','FLOOD','ROAD_DAMAGE','ROAD_BLOCKAGE','BRIDGE_DAMAGE','TRAFFIC_DISRUPTION']
KEYWORDS={'LANDSLIDE':['landslide','debris','rockfall'],'FLOOD':['flood','waterlogged','inundat'],'ROAD_DAMAGE':['pothole','road damage','collapse'],'ROAD_BLOCKAGE':['blocked','blockage','obstruction'],'BRIDGE_DAMAGE':['bridge'],'TRAFFIC_DISRUPTION':['traffic','stranded','congestion']}
def understand(text, vision, metadata):
 evidence={x:[] for x in CLASSES}; lower=(text or '').lower(); items=[]
 for label,words in KEYWORDS.items():
  conf=min(1,sum(word in lower for word in words)*.5)
  if conf:evidence[label].append(('TEXT',conf,.80));items.append(('TEXT',label,conf))
 for candidate in vision.get('incident_candidates',[]):
  if candidate['incident'] in evidence:evidence[candidate['incident']].append(('VISION',candidate['confidence'],.55));items.append(('VISION',candidate['incident'],candidate['confidence']))
 selected=(metadata or {}).get('incident_type','').upper()
 if selected in evidence:evidence[selected].append(('FIELD_METADATA',.85,.95));items.append(('FIELD_METADATA',selected,.85))
 fused={label:sum(conf*reliability for _,conf,reliability in values)/sum(reliability for *_,reliability in values) for label,values in evidence.items() if values}
 inc=max(fused,key=fused.get) if fused else 'OTHER'; confidence=round(fused.get(inc,0),3)
 supporting=[source for source,label,_ in items if label==inc]; conflicts=[source for source,label,conf in items if label!=inc and conf>=.45]
 unavailable=[]
 if not text:unavailable.append('TEXT')
 if not vision.get('available'):unavailable.append('VISION')
 if selected not in CLASSES:unavailable.append('FIELD_METADATA')
 return {'individual_modality_predictions':{'text':max((x[2] for x in items if x[0]=='TEXT'),default=None),'vision':max((x[2] for x in items if x[0]=='VISION'),default=None),'field_metadata':.85 if selected in CLASSES else None},'final_incident':inc,'final_confidence':confidence,'confidence':confidence,'contributing_evidence':[x.lower() for x in supporting],'supporting_modalities':list(dict.fromkeys(supporting)),'conflicting_modalities':list(dict.fromkeys(conflicts)),'unavailable_modalities':unavailable,'fusion_explanation':[f'{source.lower()} supports {inc}' for source in dict.fromkeys(supporting)] or ['no incident-specific evidence available']}
