def extract(text, metadata):
 s=(text or '').lower(); terms={'CRITICAL':['emergency access unavailable','major collapse','vehicles stranded'],'HIGH':['completely blocked','complete blockage'],'MODERATE':['partially blocked','restricted','damage'],'LOW':['slowly','minor']}
 for level, words in terms.items():
  hit=[w for w in words if w in s]
  if hit:return {'severity':level,'confidence':.82,'evidence':hit,'explanation':'severity language in report'}
 choice=(metadata or {}).get('severity','').upper()
 return {'severity':choice if choice in terms else 'UNKNOWN','confidence':.75 if choice in terms else 0.,'evidence':['field metadata'] if choice in terms else [],'explanation':'field-selected severity' if choice in terms else 'no severity evidence'}
