"""Optional, local Qwen2.5-VL provider; no cloud API or paid service is used."""
from __future__ import annotations
import os
from functools import lru_cache

MODEL_ID = os.getenv("QWEN_VL_MODEL_ID", "Qwen/Qwen2.5-VL-3B-Instruct")

@lru_cache(maxsize=1)
def _load_model():
    """Loads lazily so the core API still runs without GPU or vision dependencies."""
    from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration
    import torch
    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32
    model = Qwen2_5_VLForConditionalGeneration.from_pretrained(MODEL_ID, torch_dtype=dtype, device_map="auto" if device == "cuda" else None)
    if device == "cpu": model.to(device)
    return model, AutoProcessor.from_pretrained(MODEL_ID), device

class Qwen25VLProvider:
    """Produces a real image caption and hazard assessment from a local Qwen model."""
    name = "QWEN2_5_VL_LOCAL"
    def available(self):
        try:
            import transformers, qwen_vl_utils  # noqa: F401
            return True
        except ImportError:
            return False

    def analyse(self, image_path: str):
        if not self.available(): return None
        try:
            from qwen_vl_utils import process_vision_info
            model, processor, device = _load_model()
            messages=[{"role":"user","content":[{"type":"image","image":image_path},{"type":"text","text":"Describe this field-report image. Identify visible landslide, flood, road damage, road blockage, bridge damage, debris, or obstruction. State uncertainty; do not invent location or facts not visible."}]}]
            prompt=processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
            image_inputs, video_inputs=process_vision_info(messages)
            inputs=processor(text=[prompt],images=image_inputs,videos=video_inputs,padding=True,return_tensors="pt").to(device)
            generated=model.generate(**inputs,max_new_tokens=160)
            trimmed=[output[len(input_ids):] for input_ids,output in zip(inputs.input_ids,generated)]
            caption=processor.batch_decode(trimmed,skip_special_tokens=True,clean_up_tokenization_spaces=False)[0].strip()
            upper=caption.upper(); candidates=[]
            for label, terms in {"LANDSLIDE":["LANDSLIDE","DEBRIS","ROCKFALL"],"FLOOD":["FLOOD","WATERLOG","INUNDAT"],"ROAD_DAMAGE":["ROAD DAMAGE","POTHOLE","DAMAGED ROAD"],"ROAD_BLOCKAGE":["BLOCKED","OBSTRUCTION","BLOCKAGE"],"BRIDGE_DAMAGE":["BRIDGE DAMAGE","DAMAGED BRIDGE"]}.items():
                if any(term in upper for term in terms): candidates.append({"incident":label,"confidence":.72})
            if not candidates: candidates=[{"incident":"OTHER","confidence":.35}]
            return {"available":True,"provider":self.name,"incident_candidates":candidates,"observations":[caption],"limitations":["local generative model output should be reviewed for operational decisions"],"caption":caption,"caption_provenance":f"local model: {MODEL_ID}"}
        except Exception as exc:
            # Failing Qwen must not take down processing; the next local provider runs.
            return {"available":False,"provider":self.name,"incident_candidates":[],"observations":[],"limitations":[f"Qwen unavailable: {exc}"],"caption":"","caption_provenance":"unavailable"}
