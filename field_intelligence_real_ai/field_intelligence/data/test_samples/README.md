# Real Test Data Folder

Use this folder only as a convenient location for your evaluation manifests and
small local test media.

Recommended layout:

```text
data/test_samples/
├── manifest.example.jsonl
├── my_real_manifest.jsonl
└── media/
    ├── images/
    ├── videos/
    └── audio/
```

The ground-truth label must be written in the manifest's `expected` object.
The file name is never used by Feature 1 AI inference.
