COMPATIBLE=[{'LANDSLIDE','ROAD_BLOCKAGE','ROAD_DAMAGE'},{'FLOOD','ROAD_BLOCKAGE','TRAFFIC_DISRUPTION'}]
SEVERITY_ORDER={'UNKNOWN':0,'LOW':1,'MODERATE':2,'HIGH':3,'CRITICAL':4}
def agreement(current, other, distance_m, fresh):
 a=current['final_incident']; b=other['incident']; compatible=a==b or any(a in x and b in x for x in COMPATIBLE)
 severity=current.get('severity','UNKNOWN'); other_severity=other.get('severity','UNKNOWN'); severity_compatible=abs(SEVERITY_ORDER.get(severity,0)-SEVERITY_ORDER.get(other_severity,0))<=1
 score=(.40 if compatible else .05)+(.08 if severity_compatible else 0)+.22*fresh+.2*max(0,1-distance_m/25000)+.1*other['confidence']
 return min(1,score),compatible
