"""Offline provider-based location intelligence; optional NLP providers can be injected."""
from dataclasses import dataclass
import re
GAZETTEER={"bomdila":("Bomdila","TOWN",27.2648,92.4247),"itanagar":("Itanagar","TOWN",27.0844,93.6053),"tawang":("Tawang","TOWN",27.5861,91.8594),"west kameng":("West Kameng","DISTRICT",None,None)}
def location(raw,normalized,category,confidence,coords=None,provider="rule_gazetteer"):
 lat,lon=coords or (None,None)
 return {"raw_text":raw,"normalized_name":normalized,"category":category,"latitude":lat,"longitude":lon,"confidence":confidence,"original_text":raw,"normalized_location":normalized,"location_category":category.replace('_',' ').title(),"coordinates":coords,"extraction_confidence":confidence,"provider":provider}
@dataclass
class RuleGazetteerProvider:
 def extract(self,text):
  out=[]
  for match in re.finditer(r'\b(?:NH|SH)[ -]?\d+[A-Z]?\b',text,re.I):
   raw=match.group(); prefix=re.match(r'[A-Za-z]+',raw).group().upper(); out.append(location(raw,re.sub(r'\s+','-',raw.upper()),'NATIONAL_HIGHWAY' if prefix=='NH' else 'STATE_HIGHWAY',.98))
  for name,(normalized,category,lat,lon) in GAZETTEER.items():
   match=re.search(r'\b'+re.escape(name)+r'\b',text,re.I)
   if match:out.append(location(match.group(),normalized,category,.94,(lat,lon) if lat is not None else None))
  return out
@dataclass
class OptionalAdvancedNLPProvider:
 def extract(self,text): return []
def extract_locations(text,providers=None):
 if not text:return []
 found=[]; seen=set()
 for provider in providers or [RuleGazetteerProvider(),OptionalAdvancedNLPProvider()]:
  for entry in provider.extract(text):
   key=(entry['normalized_name'].lower(),entry['category'])
   if key not in seen:found.append(entry);seen.add(key)
 return found
