"""
Model Evaluation Script (Phase 5)
==================================
Evaluates the trained vision model on the test split and reports:
- Accuracy
- Precision
- Recall
- F1 Score
- Confusion Matrix
"""
import os
import sys
import json
import torch
import torch.nn as nn
from torch.utils.data import DataLoader
import torchvision.transforms as T
import torchvision.models as models
from sklearn.metrics import classification_report, confusion_matrix, precision_recall_fscore_support, accuracy_score

from training.train import FieldIncidentDataset, CLASSES


def evaluate_model(
    manifest_path: str = "data/annotations/dataset_split.json",
    model_path: str = "data/models/vision_model.pth",
):
    print("=== Phase 5: Model Evaluation on Test Dataset ===")
    if not os.path.exists(manifest_path):
        print(f"Manifest '{manifest_path}' not found.")
        return None

    with open(manifest_path, "r") as f:
        manifest = json.load(f)

    test_samples = manifest["splits"]["test"]
    if not test_samples:
        print("No test samples found in split manifest.")
        return None

    transform_test = T.Compose([
        T.Resize((224, 224)),
        T.ToTensor(),
        T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    test_ds = FieldIncidentDataset(test_samples, transform=transform_test)
    test_loader = DataLoader(test_ds, batch_size=4, shuffle=False)

    model = models.resnet18(weights=None)
    model.fc = nn.Linear(model.fc.in_features, len(CLASSES))

    if os.path.exists(model_path):
        model.load_state_dict(torch.load(model_path, map_location="cpu"))
        print(f"Loaded model checkpoint from '{model_path}'")
    else:
        print(f"Model checkpoint '{model_path}' not found. Evaluating randomly initialized weights.")

    model.eval()

    y_true = []
    y_pred = []

    with torch.no_grad():
        for images, labels in test_loader:
            outputs = model(images)
            _, preds = torch.max(outputs, 1)
            y_true.extend(labels.numpy())
            y_pred.extend(preds.numpy())

    acc = accuracy_score(y_true, y_pred)
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_true, y_pred, average="weighted", zero_division=0
    )
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(CLASSES))))

    metrics = {
        "accuracy": round(float(acc), 4),
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1_score": round(float(f1), 4),
        "confusion_matrix": cm.tolist(),
        "class_report": classification_report(
            y_true, y_pred, target_names=CLASSES, output_dict=True, zero_division=0
        ),
    }

    print("\nModel Evaluation Metrics:")
    print(f"  Accuracy:  {acc:.4f}")
    print(f"  Precision: {precision:.4f}")
    print(f"  Recall:    {recall:.4f}")
    print(f"  F1 Score:  {f1:.4f}")

    print("\nConfusion Matrix:")
    print(f"{'Class':<20} | " + " | ".join([f"{c[:4]:<4}" for c in CLASSES]))
    for idx, row in enumerate(cm):
        row_str = " | ".join([f"{val:<4}" for val in row])
        print(f"{CLASSES[idx]:<20} | {row_str}")

    eval_meta_path = os.path.join(os.path.dirname(model_path), "evaluation_results.json")
    with open(eval_meta_path, "w") as f:
        json.dump(metrics, f, indent=2)

    return metrics


if __name__ == "__main__":
    evaluate_model()
