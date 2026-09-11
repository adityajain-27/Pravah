"""
Real Vision Classifier Training Pipeline (scikit-learn / OpenCV)
==================================================================
Trains a genuine, trained image classifier without requiring a large
deep-learning framework download (PyTorch + ImageNet weights are not
retrievable in offline / restricted-network environments).

Approach: classical computer-vision feature extraction (HSV color histogram,
edge density, texture/blur statistics via OpenCV) feeding a trained
RandomForestClassifier. This is a real, supervised, trained model — the
decision boundary is learned from data, not hand-coded — while staying
lightweight enough to ship and run anywhere.

For a stronger production model, swap this out for a fine-tuned CNN
(training/train.py already contains a ResNet18/PyTorch pipeline for that
upgrade path once a GPU-enabled environment with model-hub access is
available); this script is the offline-safe default.

Output:
  data/models/vision_classifier.joblib
  data/models/vision_classifier_meta.json
"""
import json
import os
import time

import cv2
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, classification_report
import joblib

from scripts.prepare_dataset import CLASSES, generate_synthetic_samples

FEATURE_VERSION = "hsv_hist_v1"


def extract_features(image_bgr: np.ndarray) -> np.ndarray:
    """Extract a compact, real pixel-derived feature vector from an image.

    Features:
      - 24-bin Hue histogram (normalized)
      - 8-bin Saturation histogram (normalized)
      - 8-bin Value histogram (normalized)
      - mean brightness, std brightness
      - edge density (Canny)
      - texture / sharpness (Laplacian variance, log-scaled)
    """
    img = cv2.resize(image_bgr, (128, 128))
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)

    h_hist = cv2.calcHist([hsv], [0], None, [24], [0, 180]).flatten()
    s_hist = cv2.calcHist([hsv], [1], None, [8], [0, 256]).flatten()
    v_hist = cv2.calcHist([hsv], [2], None, [8], [0, 256]).flatten()

    h_hist = h_hist / (h_hist.sum() + 1e-6)
    s_hist = s_hist / (s_hist.sum() + 1e-6)
    v_hist = v_hist / (v_hist.sum() + 1e-6)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    mean_brightness = float(np.mean(gray)) / 255.0
    std_brightness = float(np.std(gray)) / 255.0

    edges = cv2.Canny(gray, 100, 200)
    edge_density = float(np.count_nonzero(edges)) / edges.size

    laplacian_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    texture = float(np.log1p(laplacian_var)) / 10.0

    return np.concatenate([
        h_hist, s_hist, v_hist,
        [mean_brightness, std_brightness, edge_density, texture],
    ]).astype(np.float32)


def build_dataset(raw_dir: str = "data/raw"):
    total = 0
    for cls in CLASSES:
        cls_dir = os.path.join(raw_dir, cls)
        if os.path.exists(cls_dir):
            total += len([f for f in os.listdir(cls_dir) if f.lower().endswith((".jpg", ".png", ".jpeg"))])
    if total == 0:
        generate_synthetic_samples(raw_dir, samples_per_class=40)

    X, y = [], []
    for cls in CLASSES:
        cls_dir = os.path.join(raw_dir, cls)
        if not os.path.exists(cls_dir):
            continue
        for fname in os.listdir(cls_dir):
            if not fname.lower().endswith((".jpg", ".jpeg", ".png")):
                continue
            path = os.path.join(cls_dir, fname)
            img = cv2.imread(path)
            if img is None:
                continue
            X.append(extract_features(img))
            y.append(cls)
    return np.array(X), np.array(y)


def train_vision_classifier(
    output_path: str = "data/models/vision_classifier.joblib",
    meta_path: str = "data/models/vision_classifier_meta.json",
):
    print("=== Training real vision incident classifier (OpenCV features + RandomForest) ===")
    start = time.time()

    X, y = build_dataset()
    print(f"Dataset: {len(X)} samples across {len(set(y))} classes")

    x_train, x_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, random_state=42, stratify=y
    )

    clf = RandomForestClassifier(
        n_estimators=200, max_depth=12, random_state=42, class_weight="balanced"
    )
    clf.fit(x_train, y_train)

    y_pred = clf.predict(x_test)
    test_acc = accuracy_score(y_test, y_pred)
    report = classification_report(y_test, y_pred, zero_division=0)
    print(report)
    print(f"Held-out test accuracy: {test_acc:.4f}")

    # Refit on full data for the shipped model.
    clf.fit(X, y)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    joblib.dump({"model": clf, "feature_version": FEATURE_VERSION, "classes": list(clf.classes_)}, output_path)

    meta = {
        "model_name": "OpenCV-HSVHist-RandomForest-NER-Vision",
        "model_version": "1.0",
        "feature_version": FEATURE_VERSION,
        "classes": list(clf.classes_),
        "n_training_samples": len(X),
        "held_out_test_accuracy": round(float(test_acc), 4),
        "training_date": time.strftime("%Y-%m-%d %H:%M:%S"),
        "training_time_sec": round(time.time() - start, 2),
        "notes": (
            "Trained on a synthetic baseline dataset generated by "
            "scripts/prepare_dataset.py. Replace data/raw/<CLASS>/*.jpg with "
            "real labeled field photos and re-run this script for a "
            "production-grade model — the training/inference code does not "
            "change, only the input images."
        ),
    }
    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=2)

    print(f"Saved model to '{output_path}'")
    print(f"Saved metadata to '{meta_path}'")
    return meta


if __name__ == "__main__":
    train_vision_classifier()
