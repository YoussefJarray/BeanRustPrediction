# =============================================================================
#  LEAF LAB — EXPORT FINE-TUNED WEIGHTS (paste as a new cell in Colab)
# =============================================================================
#
#  Why this cell: the training notebook only saved predictions (*_fold*.npz).
#  It deleted each model after the fold, so there are no state_dicts to load.
#  This cell retrains the folds you ask for and saves one .pt per fold, in the
#  exact format the dashboard expects. It resumes: folds already exported are
#  skipped.
#
#  WHERE TO RUN IT
#  ---------------
#  Paste this cell at the END of Computer_Vision_Project_v5.ipynb, in the SAME
#  Colab runtime, AFTER these cells have run:
#     - configuration / Drive mount
#     - dataset manifest + folds
#     - model helpers (make_model, train_one, predict, loader, M, folds, ...)
#  It does NOT need the earlier models: it builds fresh ones from ImageNet
#  weights and trains only the folds that are missing from EXPORT_DIR.
#
#  WHAT YOU GET
#  ------------
#  /content/gdrive/MyDrive/compvision/results/weights/
#      VGG16-BN_fold0.pt ... VGG16-BN_fold4.pt
#  and a ZIP: /content/leaf-lab-weights.zip
#
#  Then either:
#    - copy the .pt files into  D:\results\weights\   (simplest), or
#    - open the dashboard -> "Tester une image" -> "Importer des poids"
#      and drop the ZIP there.
#
#  Only ONE model is needed to test an image. VGG16-BN is the best single
#  model (CV 98.20 %) and takes ~26 min for 5 folds on a T4.
# =============================================================================

import os
import shutil
import time
from pathlib import Path

import torch

# ---------------------------------------------------------------------------
# 1. What to export
# ---------------------------------------------------------------------------
# Any subset of: ResNet50, DenseNet121, EfficientNet-B0, MobileNetV2,
#                VGG16-BN, ViT-B/16, Swin-T
EXPORT_MODELS = ["VGG16-BN"]

# Also export the proposed joint attention model? (~99 min on a T4)
# It needs VGG16-BN *and* ViT-B/16 trained inside the joint network; it is
# independent from the single models above.
EXPORT_JOINT = False

# Re-export folds that already have a .pt file (False = resume/skip).
FORCE = False

# Where to write. Defaults to the notebook's RES folder on Drive.
try:
    OUT = Path(RES) / "weights"
except NameError:
    OUT = Path("/content/gdrive/MyDrive/compvision/results/weights")
OUT.mkdir(parents=True, exist_ok=True)

ZIP_PATH = Path("/content/leaf-lab-weights.zip")

# ---------------------------------------------------------------------------
# 2. Sanity checks
# ---------------------------------------------------------------------------
assert torch.cuda.is_available(), "Use Runtime > Change runtime type > GPU (T4)."
for required in ("make_model", "train_one", "predict", "loader", "M", "folds", "prep", "DEV"):
    assert required in globals(), (
        f"'{required}' is missing. Run the notebook cells that define the data, "
        "folds and training helpers before this cell."
    )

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


def save_state(model, key, fold):
    """Atomic save so an interrupted upload never leaves a half-written .pt."""
    path = OUT / f"{key}_fold{fold}.pt"
    tmp = path.with_suffix(".pt.tmp")
    torch.save({k: v.detach().cpu() for k, v in model.state_dict().items()}, tmp)
    os.replace(tmp, path)
    print(f"  saved {path.name}  ({path.stat().st_size / 1e6:.1f} MB)")


def export_single(name):
    """Retrain the 5 folds of one timm backbone and save each state_dict."""
    tname, lr, kind = ZOO[name]
    key = SINGLE_KEYS[name]
    print(f"\n=== {name} ===")
    t0 = time.time()
    test_dl = loader(T.path, T.label, False)
    for fold, (tr, va) in enumerate(folds):
        target = OUT / f"{key}_fold{fold}.pt"
        if target.exists() and not FORCE:
            print(f"  fold {fold}: already exported, skipping")
            continue

        model = make_model(tname, kind)
        model = model.to(DEV).to(memory_format=torch.channels_last)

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
        save_state(model, key, fold)

        del model
        gc.collect()
        torch.cuda.empty_cache()

    print(f"  {name}: done in {(time.time() - t0) / 60:.1f} min")


def export_joint():
    """Retrain the joint attention model and save each fold's state_dict."""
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
        save_state(model, JOINT_KEY, fold)

        del model
        gc.collect()
        torch.cuda.empty_cache()

    print(f"  joint: done in {(time.time() - t0) / 60:.1f} min")


# ---------------------------------------------------------------------------
# 3. Run
# ---------------------------------------------------------------------------
for _name in EXPORT_MODELS:
    assert _name in SINGLE_KEYS, f"Unknown model {_name!r}; choose from {list(SINGLE_KEYS)}"
    export_single(_name)

if EXPORT_JOINT:
    export_joint()

# ---------------------------------------------------------------------------
# 4. Zip everything for the browser importer
# ---------------------------------------------------------------------------
files = sorted(OUT.glob("*_fold[0-4].pt"))
assert files, f"No .pt file was written to {OUT}"
if ZIP_PATH.exists():
    ZIP_PATH.unlink()
shutil.make_archive(str(ZIP_PATH.with_suffix("")), "zip", OUT)
print(f"\n{len(files)} weight file(s) in {OUT}")
print(f"ZIP ready: {ZIP_PATH}  ({ZIP_PATH.stat().st_size / 1e6:.1f} MB)")
print("\nDownload it, then either:")
print(r"  - unzip into D:\results\weights\, or")
print('  - dashboard > "Test an image" > "Import weights" and drop the ZIP.')
