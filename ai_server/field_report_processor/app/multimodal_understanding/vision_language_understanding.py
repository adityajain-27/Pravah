"""Offline provider chain. The default clearly identifies heuristic CV limitations."""
from PIL import Image
from field_report_processor.app.multimodal_understanding.qwen_vl_provider import Qwen25VLProvider
def result(available,provider,candidates,observations,limitations): return {"available":available,"provider":provider,"incident_candidates":candidates,"observations":observations,"limitations":limitations}
class OptionalLocalVLMProvider(Qwen25VLProvider):
 """Backward-compatible name for the real optional local Qwen2.5-VL provider."""
class ClassicalCVProvider:
 def analyse(self,image_path):
  try:
   pixels=list(Image.open(image_path).convert('RGB').resize((128,128)).getdata()); brown=sum(1 for r,g,b in pixels if r>b*1.25 and g>b*1.05)/len(pixels); blue=sum(1 for r,g,b in pixels if b>r*1.15 and b>g*1.05)/len(pixels); limitation=['colour statistics are not semantic vision-language inference']
   if brown>.18:return result(True,'CLASSICAL_CV_HEURISTIC',[{'incident':'LANDSLIDE','confidence':round(min(.72,.35+brown*1.4),3)}],['earth-toned debris-like regions detected'],limitation)
   if blue>.22:return result(True,'CLASSICAL_CV_HEURISTIC',[{'incident':'FLOOD','confidence':round(min(.68,.3+blue*1.3),3)}],['water-toned regions detected'],limitation)
   return result(True,'CLASSICAL_CV_HEURISTIC',[{'incident':'OTHER','confidence':.2}],['image analysed; no high-specificity pattern detected'],limitation)
  except Exception as exc:return result(False,'CLASSICAL_CV_HEURISTIC',[],[],[str(exc)])
def understand(image_path,providers=None):
 contract=result(False,'UNAVAILABLE',[],[],['no image supplied'])
 if image_path:
  for provider in providers or [OptionalLocalVLMProvider(),ClassicalCVProvider()]:
   possible=provider.analyse(image_path)
   if possible is not None and possible.get('available',False):contract=possible;break
 top=max(contract['incident_candidates'],key=lambda x:x['confidence'],default={'incident':'OTHER','confidence':0.0})
 caption = contract.get('caption') or ('No image was supplied.' if not contract['available'] else f"{top['incident'].replace('_', ' ').title()} candidate; " + ('; '.join(contract['observations']) or 'no detailed visual observation'))
 provenance = contract.get('caption_provenance') or ('deterministic visual-evidence summary' if contract['available'] else 'unavailable')
 return {**contract,'probable_incident':top['incident'],'confidence':top['confidence'],'evidence_provenance':contract['provider'],'caption':caption,'caption_provenance':provenance}
