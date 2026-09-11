"""
Dataset Splitting Script (Phase 4)
===================================
Performs stratified split (70% Train, 15% Validation, 15% Test) on data/processed
and creates manifest metadata in data/annotations/dataset_split.json.
"""
import os
import sys
import json
import random

CLASSES = [
    "LANDSLIDE",
    "FLOOD",
    "ROAD_BLOCKAGE",
    "ROAD_DAMAGE",
    "FALLEN_TREE",
    "NORMAL_ROAD",
]


def split_dataset(
    processed_dir: str = "data/processed",
    annotations_dir: str = "data/annotations",
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    seed: int = 42,
):
    print(f"--- Splitting dataset from '{processed_dir}' (Split: {train_ratio}/{val_ratio}/{1-train_ratio-val_ratio:.2f}) ---")
    random.seed(seed)
    os.makedirs(annotations_dir, exist_ok=True)

    splits = {"train": [], "val": [], "test": []}
    class_distribution = {}

    for cls in CLASSES:
        cls_dir = os.path.join(processed_dir, cls)
        if not os.path.exists(cls_dir):
            continue

        files = [
            os.path.join(processed_dir, cls, f)
            for f in os.listdir(cls_dir)
            if f.lower().endswith((".jpg", ".jpeg", ".png"))
        ]
        random.shuffle(files)

        n = len(files)
        n_train = int(n * train_ratio)
        n_val = int(n * val_ratio)

        train_files = files[:n_train]
        val_files = files[n_train:n_train + n_val]
        test_files = files[n_train + n_val:]

        for f in train_files:
            splits["train"].append({"image_path": f, "label": cls})
        for f in val_files:
            splits["val"].append({"image_path": f, "label": cls})
        for f in test_files:
            splits["test"].append({"image_path": f, "label": cls})

        class_distribution[cls] = {
            "total": n,
            "train": len(train_files),
            "val": len(val_files),
            "test": len(test_files),
        }

    manifest = {
        "dataset_version": "1.0",
        "seed": seed,
        "class_names": CLASSES,
        "class_distribution": class_distribution,
        "total_samples": sum(len(v) for v in splits.values()),
        "splits": splits,
    }

    manifest_path = os.path.join(annotations_dir, "dataset_split.json")
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)

    print(f"Dataset split saved to '{manifest_path}'.")
    print(f"  Train: {len(splits['train'])} | Val: {len(splits['val'])} | Test: {len(splits['test'])}")
    return manifest


if __name__ == "__main__":
    split_dataset()
