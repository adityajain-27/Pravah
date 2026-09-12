from field_report_processor.app.config import SEGMENT_SCORE_WEIGHTS
def score(row,severity,confidence,agreement,freshness,conflict=0):
 sev={'UNKNOWN':.1,'LOW':.25,'MODERATE':.5,'HIGH':.75,'CRITICAL':1}[severity]
 proximity=max(0,1-row['distance_m']/500); spatial=max(row['overlap_ratio'],proximity*.45)
 weights=SEGMENT_SCORE_WEIGHTS
 return max(0,min(1, spatial*weights['spatial']+sev*weights['severity']+confidence*weights['evidence']+agreement*weights['agreement']+freshness*weights['freshness']-conflict*weights['conflict_penalty']))
