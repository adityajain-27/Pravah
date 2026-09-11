ORDER={'UNKNOWN':0,'LOW':1,'MODERATE':2,'HIGH':3,'CRITICAL':4}
def conflict(current, other, distance_m, fresh):
 incompatible=not (current['final_incident']==other['incident'] or {current['final_incident'],other['incident']} in [{'LANDSLIDE','ROAD_BLOCKAGE'},{'FLOOD','ROAD_BLOCKAGE'}])
 sev=abs(ORDER.get(current['severity'],0)-ORDER.get(other['severity'],0))>=2
 score=(.55 if incompatible else 0)+(.25 if sev else 0)+.2*fresh*max(0,1-distance_m/5000)
 return min(1,score), ['incident conflict' if incompatible else None,'severity conflict' if sev else None]
