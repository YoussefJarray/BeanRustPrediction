# =============================================================================
#  LEAF LAB — EXPORT *TRAINED* WEIGHTS
#  Paste this cell at the END of the notebook, after the data / folds / model
#  helpers have run. It retrains the folds you select and saves the trained
#  state_dicts. It never saves a freshly instantiated model.
#
#  Start with VGG16-BN: best single model, ~26 min for 5 folds on a T4.
#  Set EXPORT_JOINT = True if you also want the joint attention model (~99 min).
# =============================================================================

import gc
import os
import time
import zipfile
from pathlib import Path

import torch

# ---------------------------------------------------------------------------
# 1. Settings
# ---------------------------------------------------------------------------
# Any subset of: ResNet50, DenseNet121, EfficientNet-B0, MobileNetV2,
#                VGG16-BN, ViT-B/16, Swin-T
EXPORT_MODELS = ["VGG16-BN"]

# Also retrain and export the joint attention model?
EXPORT_JOINT = False

# Overwrite existing .pt files. Keep True here: the old files were saved from
# an untrained model and must be replaced.
FORCE = True

OUT = (Path(RES) if "RES" in globals() else Path("/content/gdrive/MyDrive/compvision/results")) / "weights"
OUT.mkdir(parents=True, exist_ok=True)
ZIP_PATH = Path("/content/leaf-lab-weights.zip")

SINGLE_KEYS = {
    "ResNet50": "ResNet50",
    "DenseNet121": "DenseNet121",
    "EfficientNet-B0": "EfficientNet-B0",
    "MobileNetV2": "MobileNetV2",
    "VGG16-BN": "VGG16-BN",
    "ViT-B/16": "ViT-B_16",
    "Swin-T": "Swin-T",
}
JOINT_NAME = "Proposed: joint fine-tuned attention (VGG16-BN+ViT-B/16)"
JOINT_KEY = "JOINT_VGG16-BN_ViT-B_16"

# ---------------------------------------------------------------------------
# 2. Sanity checks
# ---------------------------------------------------------------------------
assert torch.cuda.is_available(), "Use Runtime > Change runtime type > GPU (T4)."

required = ["make_model", "train_one", "predict", "loader", "M", "folds", "ZOO", "EPOCHS", "N_FOLDS", "DEV"]
if EXPORT_JOINT:
    required += ["JointNet", "train_joint", "FUSE_BS"]
missing = [name for name in required if name not in globals()]
assert not missing, (
    f"Missing notebook variables: {missing}. "
    "Run the data, fold and model-helper cells before this export cell."
)

# ---------------------------------------------------------------------------
# 3. Save helper
# ---------------------------------------------------------------------------
def save_state(model, key, fold):
    """Atomic save so an interrupted run never leaves a half-written .pt."""
    path = OUT / f"{key}_fold{fold}.pt"
    tmp = path.with_suffix(".pt.tmp")
    state = {k: v.detach().cpu() for k, v in model.state_dict().items()}
    torch.save(state, tmp)
    os.replace(tmp, path)
    print(f"  saved {path.name}  ({path.stat().st_size / 1e6:.1f} MB)")


# ---------------------------------------------------------------------------
# 4. Single backbones
# ---------------------------------------------------------------------------
def export_single(name):
    """Retrain the 5 folds of one timm backbone and save each trained state_dict."""
    tname, lr, kind = ZOO[name]
    key = SINGLE_KEYS[name]
    print(f"\n=== {name} ===")
    t0 = time.time()

    for fold, (tr, va) in enumerate(folds):
        target = OUT / f"{key}_fold{fold}.pt"
        if target.exists() and not FORCE:
            print(f"  fold {fold}: already exported, skipping")
            continue

        model = make_model(tname, kind).to(DEV).to(memory_format=torch.channels_last)

        trd = M[M.src.isin(tr)]                                   # originals + augmentations
        vad = M[M.src.isin(va) & (M.is_aug == 0)].sort_values("src")

        train_one(
            model,
            loader(trd.path, trd.label, True),
            lr,
            EPOCHS,
            desc=f"{name} fold {fold + 1}/{N_FOLDS}",
        )

        pv = predict(model, loader(vad.path, vad.label, False))
        acc = float((pv.argmax(1) == vad.label.values).mean())
        print(f"  fold {fold}: held-out accuracy {acc * 100:.2f}%")
        if acc < 0.50:
            print("  WARNING: this fold is near chance — check that training ran.")

        save_state(model, key, fold)

        del model
        gc.collect()
        torch.cuda.empty_cache()

    print(f"  {name}: done in {(time.time() - t0) / 60:.1f} min")


# ---------------------------------------------------------------------------
# 5. Joint attention model
# ---------------------------------------------------------------------------
def export_joint():
    """Retrain the joint attention model and save each trained state_dict."""
    bbs = ["VGG16-BN", "ViT-B/16"]
    print(f"\n=== {JOINT_NAME} ===")
    t0 = time.time()

    for fold, (tr, va) in enumerate(folds):
        target = OUT / f"{JOINT_KEY}_fold{fold}.pt"
        if target.exists() and not FORCE:
            print(f"  fold {fold}: already exported, skipping")
            continue

        model = JointNet(bbs).to(DEV).to(memory_format=torch.channels_last)

        trd = M[M.src.isin(tr)]
        vad = M[M.src.isin(va) & (M.is_aug == 0)].sort_values("src")

        train_joint(
            model,
            loader(trd.path, trd.label, True, FUSE_BS),
            [ZOO[b][1] for b in bbs],
            EPOCHS,
            desc=f"joint fold {fold + 1}/{N_FOLDS}",
        )

        pv = predict(model, loader(vad.path, vad.label, False))
        acc = float((pv.argmax(1) == vad.label.values).mean())
        print(f"  fold {fold}: held-out accuracy {acc * 100:.2f}%")
        if acc < 0.50:
            print("  WARNING: this fold is near chance — check that training ran.")

        save_state(model, JOINT_KEY, fold)

        del model
        gc.collect()
        torch.cuda.empty_cache()

    print(f"  joint: done in {(time.time() - t0) / 60:.1f} min")


# ---------------------------------------------------------------------------
# 6. Run
# ---------------------------------------------------------------------------
for _name in EXPORT_MODELS:
    assert _name in SINGLE_KEYS, f"Unknown model {_name!r}; choose from {list(SINGLE_KEYS)}"
    export_single(_name)

if EXPORT_JOINT:
    export_joint()

# ---------------------------------------------------------------------------
# 7. ZIP only the files selected above (old bad joint files are not included)
# ---------------------------------------------------------------------------
wanted = []
for _name in EXPORT_MODELS:
    wanted += [OUT / f"{SINGLE_KEYS[_name]}_fold{f}.pt" for f in range(N_FOLDS)]
if EXPORT_JOINT:
    wanted += [OUT / f"{JOINT_KEY}_fold{f}.pt" for f in range(N_FOLDS)]

missing_files = [p.name for p in wanted if not p.exists()]
assert not missing_files, (
    f"Missing exported folds: {missing_files}. Set FORCE = True and rerun, "
    "or delete the incomplete files."
)

if ZIP_PATH.exists():
    ZIP_PATH.unlink()
with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
    for path in wanted:
        zf.write(path, arcname=path.name)

print(f"\n{len(wanted)} trained weight file(s) in {OUT}")
print(f"ZIP ready: {ZIP_PATH}  ({ZIP_PATH.stat().st_size / 1e6:.1f} MB)")
print("\nDownload it, then either:")
print(r"  - unzip into D:\results\weights\, or")
print('  - dashboard > "Test an image" > "Import weights" and drop the ZIP.')

if not EXPORT_JOINT:
    old_joint = OUT / f"{JOINT_KEY}_fold0.pt"
    if old_joint.exists():
        print("\nNOTE: old JOINT files are not in this ZIP.")
        print("      Delete them from D:\\results\\weights if they came from the untrained cell.")

# Optional auto-download in Colab:
# from google.colab import files
# files.download(str(ZIP_PATH))
