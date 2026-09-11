"""
Model Training Pipeline (Phase 5)
==================================
Trains a PyTorch vision classifier on dataset split manifest and saves checkpoint
to data/models/vision_model.pth.
"""
import os
import sys
import json
import time
import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
import torchvision.transforms as T
import torchvision.models as models
from PIL import Image

from scripts.prepare_dataset import prepare_dataset
from scripts.split_dataset import split_dataset

CLASSES = [
    "LANDSLIDE",
    "FLOOD",
    "ROAD_BLOCKAGE",
    "ROAD_DAMAGE",
    "FALLEN_TREE",
    "NORMAL_ROAD",
]


class FieldIncidentDataset(Dataset):
    def __init__(self, samples, transform=None):
        self.samples = samples
        self.transform = transform
        self.class_to_idx = {c: i for i, c in enumerate(CLASSES)}

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        item = self.samples[idx]
        img_path = item["image_path"]
        label_str = item["label"]
        label_idx = self.class_to_idx[label_str]

        try:
            img = Image.open(img_path).convert("RGB")
        except Exception:
            # Dummy tensor fallback for corrupted image during dataset load
            img = Image.new("RGB", (224, 224), color=(128, 128, 128))

        if self.transform:
            img = self.transform(img)

        return img, label_idx


def train_model(
    epochs: int = 5,
    batch_size: int = 4,
    lr: float = 0.001,
    manifest_path: str = "data/annotations/dataset_split.json",
    output_model_path: str = "data/models/vision_model.pth",
):
    print("=== Phase 5: PyTorch Vision Model Training ===")
    start_time = time.time()

    # Ensure dataset exists and is split
    if not os.path.exists(manifest_path):
        print("Dataset split manifest not found. Preparing and splitting dataset...")
        prepare_dataset()
        split_dataset()

    with open(manifest_path, "r") as f:
        manifest = json.load(f)

    train_samples = manifest["splits"]["train"]
    val_samples = manifest["splits"]["val"]

    transform_train = T.Compose([
        T.Resize((224, 224)),
        T.RandomHorizontalFlip(),
        T.ToTensor(),
        T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    transform_val = T.Compose([
        T.Resize((224, 224)),
        T.ToTensor(),
        T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    train_ds = FieldIncidentDataset(train_samples, transform=transform_train)
    val_ds = FieldIncidentDataset(val_samples, transform=transform_val)

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False)

    # Initialize model
    model = models.resnet18(weights=models.ResNet18_Weights.DEFAULT if hasattr(models, "ResNet18_Weights") else True)
    model.fc = nn.Linear(model.fc.in_features, len(CLASSES))

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model.to(device)

    criterion = nn.CrossEntropyLoss()
    optimizer = optim.Adam(model.parameters(), lr=lr)

    best_val_acc = 0.0

    for epoch in range(1, epochs + 1):
        model.train()
        running_loss = 0.0
        correct = 0
        total = 0

        for images, labels in train_loader:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()

            running_loss += loss.item() * images.size(0)
            _, preds = torch.max(outputs, 1)
            correct += torch.sum(preds == labels.data).item()
            total += labels.size(0)

        epoch_loss = running_loss / max(total, 1)
        epoch_acc = correct / max(total, 1)

        # Validation phase
        model.eval()
        val_correct = 0
        val_total = 0
        with torch.no_grad():
            for images, labels in val_loader:
                images, labels = images.to(device), labels.to(device)
                outputs = model(images)
                _, preds = torch.max(outputs, 1)
                val_correct += torch.sum(preds == labels.data).item()
                val_total += labels.size(0)

        val_acc = val_correct / max(val_total, 1)
        print(f"Epoch {epoch}/{epochs} - Train Loss: {epoch_loss:.4f} | Train Acc: {epoch_acc:.4f} | Val Acc: {val_acc:.4f}")

        if val_acc >= best_val_acc:
            best_val_acc = val_acc
            os.makedirs(os.path.dirname(output_model_path), exist_ok=True)
            torch.save(model.state_dict(), output_model_path)
            print(f" Saved checkpoint to '{output_model_path}'")

    training_time = round(time.time() - start_time, 2)
    metadata = {
        "model_name": "ResNet18-NER-Vision",
        "model_version": "1.0",
        "dataset_version": manifest.get("dataset_version", "1.0"),
        "training_date": time.strftime("%Y-%m-%d %H:%M:%S"),
        "epochs": epochs,
        "batch_size": batch_size,
        "best_val_acc": round(best_val_acc, 4),
        "training_time_sec": training_time,
        "checkpoint_path": output_model_path,
    }

    meta_path = os.path.join(os.path.dirname(output_model_path), "model_metadata.json")
    with open(meta_path, "w") as f:
        json.dump(metadata, f, indent=2)

    print(f"\nTraining completed in {training_time}s. Best Val Accuracy: {best_val_acc:.4f}")
    return metadata


if __name__ == "__main__":
    train_model(epochs=3)
