"""
Single Image Inference Test (Phase 5)
=====================================
Tests vision model inference on a single input image.
"""
import sys
from app.intelligence.vision.vision_engine import RealVisionProvider


def run_inference_test(image_path: str = "data/raw/LANDSLIDE/sample_001.jpg"):
    print(f"--- Running Vision Inference Test on '{image_path}' ---")
    provider = RealVisionProvider()
    result = provider.analyze(image_path)

    print("\nInference Output:")
    print(f"  Model Name:      {result.model_name}")
    print(f"  Model Version:   {result.model_version}")
    print(f"  Processing Mode: {result.processing_mode}")
    print(f"  Failed:          {result.failed}")
    print("  Detected Incidents:")
    for inc in result.detected_incidents:
        print(f"    - Type: {inc.type}, Confidence: {inc.confidence}")

    return result


if __name__ == "__main__":
    img = sys.argv[1] if len(sys.argv) > 1 else "data/raw/LANDSLIDE/sample_001.jpg"
    run_inference_test(img)
