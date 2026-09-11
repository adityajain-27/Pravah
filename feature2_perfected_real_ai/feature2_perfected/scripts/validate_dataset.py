"""
Dataset Validation Script (Phase 4)
=====================================
Validates image files in data/raw for corruption, invalid dimensions, or unreadable bytes.
"""
import os
import sys
from PIL import Image

CLASSES = [
    "LANDSLIDE",
    "FLOOD",
    "ROAD_BLOCKAGE",
    "ROAD_DAMAGE",
    "FALLEN_TREE",
    "NORMAL_ROAD",
]


def validate_dataset(data_dir: str = "data/raw"):
    print(f"--- Validating dataset in '{data_dir}' ---")
    if not os.path.exists(data_dir):
        print(f"Data directory '{data_dir}' does not exist. Creating default directory structure...")
        for cls in CLASSES:
            os.makedirs(os.path.join(data_dir, cls), exist_ok=True)
        print("Directory structure created.")
        return {"total_images": 0, "valid_images": 0, "corrupt_images": 0}

    total = 0
    valid = 0
    corrupt = 0
    class_counts = {}

    for cls in CLASSES:
        cls_dir = os.path.join(data_dir, cls)
        os.makedirs(cls_dir, exist_ok=True)
        files = os.listdir(cls_dir)
        cls_valid = 0
        for fname in files:
            fpath = os.path.join(cls_dir, fname)
            if os.path.isfile(fpath) and fname.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                total += 1
                try:
                    with Image.open(fpath) as img:
                        img.verify()
                    valid += 1
                    cls_valid += 1
                except Exception as e:
                    print(f"Corrupt image found: '{fpath}' ({e})")
                    corrupt += 1

        class_counts[cls] = cls_valid

    print("\nDataset Validation Summary:")
    print(f"  Total Images:   {total}")
    print(f"  Valid Images:   {valid}")
    print(f"  Corrupt Images: {corrupt}")
    for cls, count in class_counts.items():
        print(f"    - {cls}: {count} valid images")

    return {"total_images": total, "valid_images": valid, "corrupt_images": corrupt}


if __name__ == "__main__":
    raw_dir = sys.argv[1] if len(sys.argv) > 1 else "data/raw"
    validate_dataset(raw_dir)
