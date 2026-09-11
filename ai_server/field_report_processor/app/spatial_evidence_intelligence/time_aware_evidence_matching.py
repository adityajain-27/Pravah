from datetime import timezone
import math
def freshness(current, historic, half_life_hours=12):
 if not current or not historic:return 0.35
 if current.tzinfo is None: current=current.replace(tzinfo=timezone.utc)
 if historic.tzinfo is None: historic=historic.replace(tzinfo=timezone.utc)
 hours=abs((current-historic).total_seconds())/3600
 return math.exp(-math.log(2)*hours/half_life_hours)
