def classify(row,score):
 if row['intersects'] and score>=.55:return 'DIRECT'
 if score>=.35:return 'SECONDARY'
 if score>=.12:return 'MONITORING'
 return 'NONE'
