"""
Dataset Preparation Script (Phase 4)
======================================
Resizes and normalizes raw images into data/processed for training.
Generates synthetic sample images for initial baseline training if data/raw is empty.
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

CLASSES = [
    "LANDSLIDE",
    "FLOOD",
    "ROAD_BLOCKAGE",
    "ROAD_DAMAGE",
    "FALLEN_TREE",
    "NORMAL_ROAD",
]


def generate_synthetic_samples(raw_dir: str = "data/raw", samples_per_class: int = 10):
    """Generates synthetic baseline images to ensure training pipeline works end-to-end."""
    print(f"Generating {samples_per_class} baseline samples per class in '{raw_dir}'...")
    colors = {
        "LANDSLIDE": (139, 69, 19),      # Brown
        "FLOOD": (30, 144, 255),         # Dodger Blue
        "ROAD_BLOCKAGE": (178, 34, 34),  # Firebrick
        "ROAD_DAMAGE": (105, 105, 105),  # Dim Gray
        "FALLEN_TREE": (34, 139, 34),    # Forest Green
        "NORMAL_ROAD": (128, 128, 128),  # Gray
    }

    for cls in CLASSES:
        cls_dir = os.path.join(raw_dir, cls)
        os.makedirs(cls_dir, exist_ok=True)

        for i in range(samples_per_class):
            img_path = os.path.join(cls_dir, f"sample_{i+1:03d}.jpg")
            if not os.path.exists(img_path):
                # Create 224x224 synthetic image with class color pattern
                base_color = colors.get(cls, (128, 128, 128))
                noise = np.random.randint(-20, 20, (224, 224, 3), dtype=np.int16)
                img_arr = np.clip(np.array(base_color, dtype=np.int16) + noise, 0, 255).astype(np.uint8)
                img = Image.fromarray(img_arr)
                draw = ImageDraw.Draw(img)
                draw.text((10, 10), f"{cls} {i+1}", fill=(255, 255, 255))
                img.save(img_path, quality=90)

    print("Synthetic baseline dataset generated successfully.")


def prepare_dataset(raw_dir: str = "data/raw", processed_dir: str = "data/processed", target_size=(224, 224)):
    print(f"--- Preparing dataset from '{raw_dir}' → '{processed_dir}' ---")

    # Check if raw_dir has images; if empty generate synthetic baseline
    total_found = 0
    for cls in CLASSES:
        cls_dir = os.path.join(raw_dir, cls)
        if os.path.exists(cls_dir):
            total_found += len([f for f in os.listdir(cls_dir) if f.lower().endswith((".jpg", ".png", ".jpeg"))])

    if total_found == 0:
        generate_synthetic_samples(raw_dir, samples_per_class=10)

    processed_count = 0
    for cls in CLASSES:
        src_cls_dir = os.path.join(raw_dir, cls)
        dst_cls_dir = os.path.join(processed_dir, cls)
        os.makedirs(dst_cls_dir, exist_ok=True)

        if not os.path.exists(src_cls_dir):
            continue

        for fname in os.listdir(src_cls_dir):
            src_path = os.path.join(src_cls_dir, fname)
            if os.path.isfile(src_path) and fname.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                try:
                    with Image.open(src_path) as img:
                        img = img.convert("RGB")
                        img_resized = img.resize(target_size, Image.Resampling.BILINEAR)
                        dst_path = os.path.join(dst_cls_dir, fname)
                        img_resized.save(dst_path, "JPEG", quality=92)
                        processed_count += 1
                except Exception as e:
                    print(f"Error processing '{src_path}': {e}")

    print(f"Dataset preparation complete: {processed_count} images resized and saved to '{processed_dir}'.")
    return processed_count


if __name__ == "__main__":
    raw = sys.argv[1] if len(sys.argv) > 1 else "data/raw"
    proc = sys.argv[2] if len(sys.argv) > 2 else "data/processed"
    prepare_dataset(raw, proc)
