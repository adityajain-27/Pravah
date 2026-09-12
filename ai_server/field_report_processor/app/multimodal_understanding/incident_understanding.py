import re
CLASSES=['LANDSLIDE','FLOOD','ROAD_DAMAGE','ROAD_BLOCKAGE','BRIDGE_DAMAGE','TRAFFIC_DISRUPTION']
KEYWORDS={'LANDSLIDE':['landslide','debris','rockfall','slope failure','boulder'],'FLOOD':['flood','waterlogged','inundat','overflow','submerged'],'ROAD_DAMAGE':['pothole','road damage','collapse','washed out','crack'],'ROAD_BLOCKAGE':['blocked','blockage','obstruction','impassable','fallen tree'],'BRIDGE_DAMAGE':['bridge','culvert','span damage'],'TRAFFIC_DISRUPTION':['traffic','stranded','congestion','gridlock','jam']}

def text_signal(text,label,phrases):
 tokens=re.findall(r"[a-z]+",text.lower()); joined=' '.join(tokens)
 hits=0
 for phrase in phrases:
  words=phrase.split()
  # Phrase matching catches multi-word evidence; prefix matching handles
  # normal inflection (inundated/inundation) without relying on exact text.
  if phrase in joined or any(any(token.startswith(word[:5]) for token in tokens) for word in words):hits+=1
 return min(1,hits*.42)
def understand(text, vision, metadata):
 evidence={x:[] for x in CLASSES}; lower=(text or '').lower(); items=[]
 for label,words in KEYWORDS.items():
  conf=text_signal(lower,label,words)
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
