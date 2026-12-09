"""
Reads the result files once and computes every number shown in the UI.

Nothing is hard-coded: if the notebook is re-run and the folder is replaced,
the dashboard simply reads the new files.
"""
from __future__ import annotations

import math
import re
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix, precision_recall_fscore_support

from config import IMAGE_EXTENSIONS

# --------------------------------------------------------------------------
# Model catalogue
# --------------------------------------------------------------------------

# Models that are a single timm backbone and can be re-built for live inference.
SINGLE_MODELS = {
    "ResNet50": "resnet50",
    "DenseNet121": "densenet121",
    "EfficientNet-B0": "efficientnet_b0",
    "MobileNetV2": "mobilenetv2_100",
    "VGG16-BN": "vgg16_bn",
    "ViT-B/16": "vit_base_patch16_224",
    "Swin-T": "swin_tiny_patch4_window7_224",
}

JOINT_NAME = "Proposed: joint fine-tuned attention (VGG16-BN+ViT-B/16)"
JOINT_KEY = "JOINT_VGG16-BN_ViT-B_16"

CNNS = ["ResNet50", "DenseNet121", "EfficientNet-B0", "MobileNetV2", "VGG16-BN"]
ALL_BASELINES = CNNS + ["ViT-B/16", "Swin-T"]

# Late fusion is rebuilt from stored probabilities (or live member models).
LATE_FUSION = {
    "Late fusion soft (CNNs)": {"method": "soft", "members": CNNS},
    "Late fusion soft (all fine-tuned)": {"method": "soft", "members": ALL_BASELINES},
    "Late fusion hard vote (all fine-tuned)": {"method": "hard", "members": ALL_BASELINES},
    "Late fusion weighted (VGG+ViT+Swin)": {
        "method": "weighted",
        "members": ["VGG16-BN", "ViT-B/16", "Swin-T"],
    },
}

# These models were trained on frozen features; their weights are not part of v1.
PREDICTIONS_ONLY_PREFIXES = ("FeatExtract", "Early fusion", "Attention fusion", "Stacking")

Z_95 = 1.959963984540054
ASSET_SUFFIX = re.compile(r"[^A-Za-z0-9+.\-]+")

# Augmentation factor used during training (9x as per notebook)
AUGMENTATION_FACTOR = 9
# Original unique images in the pooled set (each appears once in 5-fold CV)
N_UNIQUE_IMAGES = 1167
# Total training images after augmentation: unique * augmentation factor
N_AUGMENTED_IMAGES = N_UNIQUE_IMAGES * AUGMENTATION_FACTOR  # 10503


# --------------------------------------------------------------------------
# Small statistics helpers (also used by the API and the tests)
# --------------------------------------------------------------------------

def wilson_ci(correct: int, total: int, z: float = Z_95) -> tuple[float, float]:
    """Wilson score interval in percent, the honest CI for a small test set."""
    if total <= 0:
        return (0.0, 0.0)
    p = correct / total
    denom = 1 + z * z / total
    centre = (p + z * z / (2 * total)) / denom
    half = z * math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / denom
    return (round(100 * max(0.0, centre - half), 2), round(100 * min(1.0, centre + half), 2))


def accuracy_percent(y_true: np.ndarray, probs: np.ndarray) -> float:
    if len(y_true) == 0:
        return 0.0
    return round(100 * float((probs.argmax(1) == y_true).mean()), 4)


def class_metrics(y_true: np.ndarray, y_pred: np.ndarray, class_names: list[str]) -> list[dict]:
    """Precision / recall / F1 per class plus the macro average."""
    labels = list(range(len(class_names)))
    precision, recall, f1, support = precision_recall_fscore_support(
        y_true, y_pred, labels=labels, zero_division=0
    )
    rows = [
        {
            "class": name,
            "precision": round(float(precision[i]), 4),
            "recall": round(float(recall[i]), 4),
            "f1": round(float(f1[i]), 4),
            "support": int(support[i]),
        }
        for i, name in enumerate(class_names)
    ]
    rows.append(
        {
            "class": "macro",
            "precision": round(float(np.mean(precision)), 4),
            "recall": round(float(np.mean(recall)), 4),
            "f1": round(float(np.mean(f1)), 4),
            "support": int(np.sum(support)),
        }
    )
    return rows


def macro_f1(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return round(float(precision_recall_fscore_support(
        y_true, y_pred, average="macro", zero_division=0
    )[2]), 4)


def mcnemar_exact(right_a: np.ndarray, right_b: np.ndarray) -> dict:
    """Exact McNemar: two-sided binomial test on the discordant pairs."""
    from scipy.stats import binomtest

    a_only = int(np.sum(right_a & ~right_b))   # A fixes, B misses
    b_only = int(np.sum(~right_a & right_b))   # B fixes, A misses
    n = a_only + b_only
    p = float(binomtest(a_only, n, 0.5).pvalue) if n else 1.0
    return {
        "a_only": a_only,
        "b_only": b_only,
        "discordant": n,
        "p_value": round(p, 4),
        "significant": bool(n > 0 and p < 0.05),
    }


def hard_vote(prob_list: list[np.ndarray]) -> np.ndarray:
    """Majority vote per image, ties broken by the highest mean probability."""
    stack = np.stack(prob_list)                 # (models, images, classes)
    votes = stack.argmax(2)
    mean = stack.mean(0)
    out = np.zeros_like(mean)
    for i in range(mean.shape[0]):
        counts = np.bincount(votes[:, i], minlength=mean.shape[1])
        winners = np.flatnonzero(counts == counts.max())
        winner = winners[0] if len(winners) == 1 else winners[np.argmax(mean[i, winners])]
        out[i, winner] = 1.0
    return out


def combine_probs(
    names: list[str],
    probs: dict[str, np.ndarray],
    method: str,
    cv_acc: dict[str, float] | None = None,
) -> np.ndarray:
    """Build an ensemble from stored probabilities. No weights needed."""
    arrays = [probs[n] for n in names if n in probs]
    if not arrays:
        raise ValueError("no usable members")
    if method == "hard":
        return hard_vote(arrays)
    if method == "weighted":
        weights = np.array([max(cv_acc.get(n, 1.0), 1e-6) for n in names if n in probs])
        weights = weights / weights.sum()
        return np.tensordot(weights, np.stack(arrays), axes=(0, 0))
    return np.mean(np.stack(arrays), axis=0)     # soft vote


def asset_key(name: str) -> str:
    """'ViT-B/16' -> 'ViT-B_16'; used to find result_<key>.png files."""
    return ASSET_SUFFIX.sub("_", name)


def confidence_hist(y_true: np.ndarray, probs: np.ndarray) -> dict:
    """Histogram of the max softmax, split correct/wrong (10 bins of 10 %)."""
    if probs is None or len(y_true) == 0 or len(probs) == 0:
        return {"bins": [], "correct": [], "wrong": [], "mean_right": 0.0, "mean_wrong": 0.0}
    pred = probs.argmax(1)
    conf = probs.max(1)
    right = pred == y_true
    idx = np.clip((conf * 10).astype(int), 0, 9)
    return {
        "bins": [round(float(e), 2) for e in np.linspace(0, 1, 11)[:-1]],
        "correct": np.bincount(idx[right], minlength=10).tolist(),
        "wrong": np.bincount(idx[~right], minlength=10).tolist(),
        "mean_right": round(float(conf[right].mean()), 4) if right.any() else 0.0,
        "mean_wrong": round(float(conf[~right].mean()), 4) if (~right).any() else 0.0,
    }


def _downsample(points_fpr, points_tpr, max_points: int = 61):
    """Keep at most max_points ROC points, always including both endpoints."""
    n = len(points_fpr)
    if n <= max_points:
        return points_fpr, points_tpr
    idx = sorted(set(np.linspace(0, n - 1, max_points).round().astype(int).tolist()))
    return [round(float(points_fpr[i]), 4) for i in idx], [round(float(points_tpr[i]), 4) for i in idx]


def roc_curves(y_true: np.ndarray, probs: np.ndarray, class_names: list[str]) -> dict | None:
    """One-vs-rest ROC per class plus the macro average, for charting.

    Points are down-sampled so the JSON stays small; AUCs are computed on the
    full curves before sampling.
    """
    if probs is None or len(y_true) == 0 or len(probs) == 0 or not class_names:
        return None
    try:
        from sklearn.metrics import auc, roc_curve
    except Exception:  # noqa: BLE001
        return None
    per_class = []
    aucs = []
    for c in range(len(class_names)):
        binary = (y_true == c).astype(int)
        if binary.sum() == 0 or binary.sum() == len(binary):
            continue
        fpr, tpr, _ = roc_curve(binary, probs[:, c])
        value = round(float(auc(fpr, tpr)), 4)
        aucs.append(value)
        fpr_s, tpr_s = _downsample(fpr.tolist(), tpr.tolist())
        per_class.append({
            "class": class_names[c],
            "auc": value,
            "fpr": fpr_s,
            "tpr": tpr_s,
        })
    if not per_class:
        return None
    return {
        "per_class": per_class,
        "macro_auc": round(float(np.mean(aucs)), 4) if aucs else None,
    }


def calibration_curve(y_true: np.ndarray, probs: np.ndarray, bins: int = 10) -> dict | None:
    """Reliability diagram data: per confidence bin, mean confidence vs accuracy."""
    if probs is None or len(y_true) == 0 or len(probs) == 0:
        return None
    pred = probs.argmax(1)
    conf = probs.max(1)
    right = (pred == y_true)
    idx = np.clip((conf * bins).astype(int), 0, bins - 1)
    points = []
    for b in range(bins):
        mask = idx == b
        count = int(mask.sum())
        if not count:
            continue
        points.append({
            "bin": round((b + 0.5) / bins, 3),
            "mean_confidence": round(float(conf[mask].mean()), 4),
            "accuracy": round(float(right[mask].mean()), 4),
            "count": count,
        })
    if not points:
        return None
    # Mean absolute gap between confidence and realised accuracy (lower is better).
    gap = float(np.average(
        [abs(p["mean_confidence"] - p["accuracy"]) for p in points],
        weights=[p["count"] for p in points],
    ))
    return {"points": points, "ece": round(gap, 4)}


def verdict_from_counts(a_only: int, b_only: int, n: int, significant: bool) -> dict:
    """Translate discordant counts into a plain verdict for the UI.

    The pooled OOF accuracy gap is exactly ``(a_only - b_only) / n``.
    """
    margin_images = int(a_only - b_only)
    if margin_images == 0:
        verdict = "tie"
        winner = "tie"
    elif significant:
        verdict = "clear_win"
        winner = "a" if margin_images > 0 else "b"
    else:
        verdict = "narrow_lead"
        winner = "a" if margin_images > 0 else "b"
    return {
        "winner": winner,
        "verdict": verdict,
        "margin_images": margin_images,
        "margin_points": round(100 * margin_images / n, 4) if n else 0.0,
    }


# --------------------------------------------------------------------------
# The store
# --------------------------------------------------------------------------

class ResultsStore:
    def __init__(self, results_dir: Path, weights_dir: Path | None = None):
        self.dir = Path(results_dir)
        self.weights_dir = Path(weights_dir) if weights_dir else self.dir / "weights"
        self.df = pd.DataFrame()
        self.class_names: list[str] = []
        self.models: list[str] = []
        self.y = np.array([], dtype=int)
        self.y_test = np.array([], dtype=int)
        self.oof: dict[str, np.ndarray] = {}
        self.test: dict[str, np.ndarray] = {}
        self.fold_of = np.array([], dtype=int)
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self._metrics: dict[str, dict] = {}
        self._assets: dict[str, str] = {}
        self._load()

    # -- loading -----------------------------------------------------------

    def _load(self) -> None:
        self._load_csv()
        self._load_predictions()
        self._build_fold_map()
        self._scan_assets()
        self._check_consistency()

    def _load_csv(self) -> None:
        path = self.dir / "comparison_table.csv"
        if not path.exists():
            self.errors.append(f"comparison_table.csv not found in {self.dir}")
            return
        try:
            self.df = pd.read_csv(path)
            self.df.columns = [c.strip() for c in self.df.columns]
            self.models = [str(m) for m in self.df["Model"].tolist()]
        except Exception as exc:                       # noqa: BLE001
            self.errors.append(f"Could not read comparison_table.csv: {exc}")

    def _load_predictions(self) -> None:
        path = self.dir / "all_predictions.npz"
        if not path.exists():
            self.errors.append(f"all_predictions.npz not found in {self.dir}")
            return
        try:
            data = np.load(path, allow_pickle=True)
        except Exception as exc:                       # noqa: BLE001
            self.errors.append(f"Could not read all_predictions.npz: {exc}")
            return

        self.class_names = [str(c) for c in data["class_names"]] if "class_names" in data else []
        self.y = data["y"].astype(int) if "y" in data else np.array([], dtype=int)
        self.y_test = data["y_test"].astype(int) if "y_test" in data else np.array([], dtype=int)

        for key in data.files:
            if key.endswith("__oof"):
                self.oof[key[:-5]] = data[key]
            elif key.endswith("__test"):
                self.test[key[:-6]] = data[key]

        # Add models that only exist in the npz (CSV should win for ordering).
        for name in sorted(set(self.oof) | set(self.test)):
            if name not in self.models:
                self.models.append(name)

    def _build_fold_map(self) -> None:
        """The fold split is shared by every model, so one family of files is enough."""
        if len(self.y) == 0:
            return
        suffix = "_fold0.npz"
        bases = [
            path.name[: -len(suffix)]
            for path in self.dir.glob(f"*{suffix}")
            if not path.name.startswith("feat_")
            and all((self.dir / f"{path.name[:-len(suffix)]}_fold{k}.npz").exists() for k in range(5))
        ]
        # Prefer a baseline model, but any complete family gives the same split.
        for base in sorted(bases, key=lambda b: (b != "VGG16-BN", b)):
            try:
                fold_of = np.full(len(self.y), -1, dtype=int)
                for k in range(5):
                    with np.load(self.dir / f"{base}_fold{k}.npz") as fold:
                        fold_of[fold["val_src"].astype(int)] = k
                if (fold_of >= 0).all():
                    self.fold_of = fold_of
                    return
            except Exception:                      # noqa: BLE001, S112
                continue
        self.warnings.append("Could not rebuild the fold split from the *_fold*.npz files; using pooled OOF.")

    def _scan_assets(self) -> None:
        for path in self.dir.glob("result_*.png"):
            self._assets[path.stem[len("result_"):]] = path.name
        for name in ("augmentation_examples.png", "confusion_matrices_cv.png",
                     "confusion_matrices_test.png", "failed_guesses.png"):
            if (self.dir / name).exists():
                self._assets[name] = name

    # -- helpers -----------------------------------------------------------

    def has_model(self, name: str) -> bool:
        return name in self.oof or name in self.test

    def row(self, name: str) -> pd.Series | None:
        if self.df.empty or "Model" not in self.df:
            return None
        hit = self.df[self.df["Model"] == name]
        return hit.iloc[0] if len(hit) else None

    def type_of(self, name: str) -> str:
        row = self.row(name)
        if row is not None and isinstance(row.get("Type"), str):
            return row["Type"]
        if name in SINGLE_MODELS:
            return "Transformer" if name in ("ViT-B/16", "Swin-T") else "CNN"
        if name == JOINT_NAME or name in LATE_FUSION:
            return "Hybrid"
        return "Hybrid"

    def cv_accuracy(self, name: str) -> float:
        return float(self.metrics(name)["cv"]["mean"])

    def asset_for(self, name: str) -> str | None:
        key = asset_key(name)
        if key in self._assets:
            return self._assets[key]
        return self._assets.get(name)

    # -- metrics -----------------------------------------------------------

    def metrics(self, name: str) -> dict:
        if name in self._metrics:
            return self._metrics[name]

        row = self.row(name)
        oof = self.oof.get(name)
        test = self.test.get(name)
        n_classes = len(self.class_names) or 3

        cv_mean = cv_std = 0.0
        per_fold: list[float] = []
        cv_pooled = 0.0
        cv_f1 = 0.0
        cv_conf = np.zeros((n_classes, n_classes), dtype=int)
        cv_per_class: list[dict] = []
        confidence = {"bins": [], "correct": [], "wrong": [], "mean_right": 0.0, "mean_wrong": 0.0}

        if oof is not None and len(self.y):
            pred = oof.argmax(1)
            per_fold = [
                accuracy_percent(self.y[self.fold_of == k], oof[self.fold_of == k])
                for k in range(5)
            ] if len(self.fold_of) == len(self.y) and (self.fold_of >= 0).all() else []
            if per_fold:
                cv_mean = round(float(np.mean(per_fold)), 4)
                cv_std = round(float(np.std(per_fold)), 4)
            else:
                cv_mean = accuracy_percent(self.y, oof)
            cv_pooled = accuracy_percent(self.y, oof)
            cv_f1 = macro_f1(self.y, pred)
            cv_conf = confusion_matrix(self.y, pred, labels=list(range(n_classes)))
            cv_per_class = class_metrics(self.y, pred, self.class_names)

            confidence = confidence_hist(self.y, oof)

        test_acc = 0.0
        test_correct = 0
        test_conf = np.zeros((n_classes, n_classes), dtype=int)
        test_per_class: list[dict] = []
        test_f1 = 0.0
        ci = (0.0, 0.0)
        if test is not None and len(self.y_test):
            pred_t = test.argmax(1)
            test_correct = int((pred_t == self.y_test).sum())
            test_acc = accuracy_percent(self.y_test, test)
            ci = wilson_ci(test_correct, len(self.y_test))
            test_f1 = macro_f1(self.y_test, pred_t)
            test_conf = confusion_matrix(self.y_test, pred_t, labels=list(range(n_classes)))
            test_per_class = class_metrics(self.y_test, pred_t, self.class_names)

        params = None
        train_min = None
        if row is not None:
            params = _num(row.get("Params (M)"))
            train_min = _num(row.get("Train time (min)"))

        detail = {
            "name": name,
            "type": self.type_of(name),
            "params_m": params,
            "train_min": train_min,
            "classes": self.class_names,
            "csv": {
                "cv_mean": _num(row.get("CV acc % (mean)")) if row is not None else None,
                "cv_std": _num(row.get("CV acc % (std)")) if row is not None else None,
                "cv_macro_f1": _num(row.get("CV macro-F1")) if row is not None else None,
                "test_acc": _num(row.get("Test acc %")) if row is not None else None,
            },
            "cv": {
                "mean": cv_mean,
                "std": cv_std,
                "per_fold": per_fold,
                "pooled_acc": cv_pooled,
                "macro_f1": cv_f1,
                "n": int(len(self.y)),
                "confusion": cv_conf.tolist(),
                "per_class": cv_per_class,
            },
            "test": {
                "acc": test_acc,
                "ci_low": ci[0],
                "ci_high": ci[1],
                "correct": test_correct,
                "n": int(len(self.y_test)),
                "macro_f1": test_f1,
                "confusion": test_conf.tolist(),
                "per_class": test_per_class,
            },
            "confidence": confidence,
            "confidence_test": (
                confidence_hist(self.y_test, test)
                if test is not None and len(self.y_test)
                else {"bins": [], "correct": [], "wrong": [], "mean_right": 0.0, "mean_wrong": 0.0}
            ),
            "roc": {
                "cv": roc_curves(self.y, oof, self.class_names) if oof is not None else None,
                "test": roc_curves(self.y_test, test, self.class_names) if test is not None else None,
            },
            "calibration": calibration_curve(self.y, oof) if oof is not None else None,
            "attention": self._attention(name),
            "result_image": self.asset_for(name),
        }
        self._metrics[name] = detail
        return detail

    def _attention(self, name: str) -> dict | None:
        if name != JOINT_NAME:
            return None
        folds = []
        for k in range(5):
            path = self.dir / f"{JOINT_KEY}_fold{k}.npz"
            if not path.exists():
                continue
            try:
                with np.load(path) as fold:
                    if "att" in fold.files:
                        folds.append([round(float(v), 4) for v in fold["att"]])
            except Exception:                      # noqa: BLE001, S112
                continue
        if not folds:
            return None
        overall = np.mean(np.array(folds), axis=0)
        return {
            "labels": ["VGG16-BN", "ViT-B/16"],
            "per_fold": folds,
            "overall": [round(float(v), 4) for v in overall],
        }

    def summary(self, name: str) -> dict:
        m = self.metrics(name)
        return {
            "name": name,
            "type": m["type"],
            "params_m": m["params_m"],
            "train_min": m["train_min"],
            "cv_mean": m["cv"]["mean"],
            "cv_std": m["cv"]["std"],
            "cv_macro_f1": m["cv"]["macro_f1"],
            "test_acc": m["test"]["acc"],
            "test_ci": [m["test"]["ci_low"], m["test"]["ci_high"]],
            "test_macro_f1": m["test"]["macro_f1"],
            "per_fold": m["cv"]["per_fold"],
            "has_oof": name in self.oof,
            "has_test": name in self.test,
        }

    def best_cv(self) -> str | None:
        candidates = [m for m in self.models if m in self.oof]
        if not candidates:
            return None
        return max(candidates, key=lambda n: self.metrics(n)["cv"]["mean"])

    # -- consistency check -------------------------------------------------

    def _check_consistency(self) -> None:
        """Warn in the console if recomputed numbers drift from the CSV."""
        for name in self.models:
            row = self.row(name)
            if row is None or not self.has_model(name):
                continue
            m = self.metrics(name)
            checks = [
                ("CV acc mean", m["cv"]["mean"], _num(row.get("CV acc % (mean)"))),
                ("CV acc std", m["cv"]["std"], _num(row.get("CV acc % (std)"))),
                ("CV macro-F1", m["cv"]["macro_f1"], _num(row.get("CV macro-F1"))),
                ("Test acc", m["test"]["acc"], _num(row.get("Test acc %"))),
                ("Test macro-F1", m["test"]["macro_f1"], _num(row.get("Test macro-F1"))),
            ]
            for label, got, expected in checks:
                if expected is None or got is None:
                    continue
                if abs(float(got) - float(expected)) > 0.05:
                    self.warnings.append(
                        f"{name}: {label} recomputed {got} but CSV says {expected}"
                    )

    # -- ensemble / comparison --------------------------------------------

    def cv_weights(self) -> dict[str, float]:
        return {n: float(self.metrics(n)["cv"]["mean"]) for n in self.models if n in self.oof}

    def ensemble(self, names: list[str], method: str) -> dict:
        names = [n for n in names if n in self.oof]
        if not names:
            raise ValueError("No model with stored predictions was selected.")

        weights = self.cv_weights()
        oof = combine_probs(names, self.oof, method, weights)
        test = combine_probs(names, self.test, method, weights) if all(
            n in self.test for n in names
        ) else None

        per_fold = []
        if len(self.fold_of) == len(self.y) and (self.fold_of >= 0).all():
            per_fold = [
                accuracy_percent(self.y[self.fold_of == k], oof[self.fold_of == k])
                for k in range(5)
            ]
        cv_mean = round(float(np.mean(per_fold)), 4) if per_fold else accuracy_percent(self.y, oof)
        cv_std = round(float(np.std(per_fold)), 4) if per_fold else 0.0

        test_acc, ci, correct = 0.0, (0.0, 0.0), 0
        if test is not None and len(self.y_test):
            correct = int((test.argmax(1) == self.y_test).sum())
            test_acc = accuracy_percent(self.y_test, test)
            ci = wilson_ci(correct, len(self.y_test))

        best = self.best_cv()
        comparison = None
        if best:
            best_right = self.oof[best].argmax(1) == self.y
            ens_right = oof.argmax(1) == self.y
            test_ns = mcnemar_exact(ens_right, best_right)
            comparison = {
                "best_single": best,
                **test_ns,
                **verdict_from_counts(
                    test_ns["a_only"], test_ns["b_only"], len(self.y), test_ns["significant"]
                ),
                "best_cv_mean": float(self.metrics(best)["cv"]["mean"]),
                "best_per_fold": self.metrics(best)["cv"]["per_fold"],
            }

        n_classes = len(self.class_names) or 3
        return {
            "models": names,
            "method": method,
            "cv": {
                "mean": cv_mean,
                "std": cv_std,
                "per_fold": per_fold,
                "pooled_acc": accuracy_percent(self.y, oof),
                "confusion": confusion_matrix(
                    self.y, oof.argmax(1), labels=list(range(n_classes))
                ).tolist(),
                "per_class": class_metrics(self.y, oof.argmax(1), self.class_names),
                "n": int(len(self.y)),
            },
            "test": {
                "available": test is not None,
                "acc": test_acc,
                "ci_low": ci[0],
                "ci_high": ci[1],
                "correct": correct,
                "n": int(len(self.y_test)),
                "confusion": (
                    confusion_matrix(self.y_test, test.argmax(1), labels=list(range(n_classes))).tolist()
                    if test is not None else []
                ),
                "per_class": (
                    class_metrics(self.y_test, test.argmax(1), self.class_names)
                    if test is not None else []
                ),
            },
            "comparison": comparison,
        }

    def disagreement_matrix(self) -> dict:
        names = [n for n in self.models if n in self.oof]
        preds = {n: self.oof[n].argmax(1) for n in names}
        size = len(names)
        matrix = [[0.0] * size for _ in range(size)]
        for i, a in enumerate(names):
            for j, b in enumerate(names):
                if i == j:
                    continue
                matrix[i][j] = round(100 * float((preds[a] != preds[b]).mean()), 2)
        return {"models": names, "matrix": matrix}

    def hard_images(self) -> dict:
        names = [n for n in self.models if n in self.oof]
        if not names:
            return {"models": 0, "histogram": [], "near_miss": 0, "total": int(len(self.y))}
        wrong = np.stack([self.oof[n].argmax(1) != self.y for n in names]).sum(0)
        counts = np.bincount(wrong, minlength=len(names) + 1).tolist()
        # "nearly all models miss" = at least all but one model is wrong
        near_miss = int(np.sum(wrong >= max(len(names) - 1, 1)))
        return {
            "models": len(names),
            "histogram": counts,
            "near_miss": near_miss,
            "total": int(len(self.y)),
            "threshold": max(len(names) - 1, 1),
        }

    def compare(self, name_a: str, name_b: str) -> dict:
        if name_a not in self.oof or name_b not in self.oof:
            raise ValueError("Both models need stored OOF predictions.")
        right_a = self.oof[name_a].argmax(1) == self.y
        right_b = self.oof[name_b].argmax(1) == self.y
        test = mcnemar_exact(right_a, right_b)
        verdict = verdict_from_counts(test["a_only"], test["b_only"], len(self.y), test["significant"])
        winner_name = (
            name_a if verdict["winner"] == "a"
            else name_b if verdict["winner"] == "b"
            else None
        )
        return {
            "model_a": name_a,
            "model_b": name_b,
            "n": int(len(self.y)),
            "table": {
                "both_right": int(np.sum(right_a & right_b)),
                "a_only": test["a_only"],
                "b_only": test["b_only"],
                "both_wrong": int(np.sum(~right_a & ~right_b)),
            },
            "mcnemar": test,
            "a": self.summary(name_a),
            "b": self.summary(name_b),
            "winner": verdict["winner"],
            "winner_name": winner_name,
            "verdict": verdict["verdict"],
            "margin_images": verdict["margin_images"],
            "margin_points": verdict["margin_points"],
        }

    # -- weights -----------------------------------------------------------

    def weight_status(self) -> list[dict]:
        out = []
        for name in self.models:
            out.append(self._weight_row(name))
        return out

    def _weight_row(self, name: str) -> dict:
        if name in SINGLE_MODELS or name == JOINT_NAME:
            key = JOINT_KEY if name == JOINT_NAME else name.replace("/", "_")
            present = [
                k for k in range(5)
                if (self.weights_dir / f"{key}_fold{k}.pt").exists()
            ]
            count = len(present)
            if count == 5:
                state, reason = "ready", None
            elif count == 0:
                state, reason = "no_weights", f"No file found: {key}_fold0.pt ... _fold4.pt"
            else:
                missing = [k for k in range(5) if k not in present]
                state, reason = "partial", f"Missing fold {', '.join(map(str, missing))}"
            return {
                "model": name,
                "type": self.type_of(name),
                "kind": "joint" if name == JOINT_NAME else "single",
                "state": state,
                "folds_present": count,
                "folds_required": 5,
                "folds_found": present,
                "key": key,
                "reason": reason,
            }

        if name in LATE_FUSION:
            members = LATE_FUSION[name]["members"]
            ready = [m for m in members if self._weight_row(m)["state"] == "ready"]
            return {
                "model": name,
                "type": self.type_of(name),
                "kind": "late_fusion",
                "state": "computed",
                "folds_present": 0,
                "folds_required": 0,
                "folds_found": [],
                "key": None,
                "members": members,
                "members_ready": len(ready),
                "reason": f"Computed from {len(ready)}/{len(members)} ready member models",
            }

        prefix = next((p for p in PREDICTIONS_ONLY_PREFIXES if name.startswith(p)), None)
        reason = (
            "Frozen-feature model: predictions only (no live inference in v1)."
            if prefix else "No live inference available for this model."
        )
        return {
            "model": name,
            "type": self.type_of(name),
            "kind": "predictions_only",
            "state": "predictions_only",
            "folds_present": 0,
            "folds_required": 0,
            "folds_found": [],
            "key": None,
            "reason": reason,
        }

    def ready_models(self) -> list[str]:
        return [
            row["model"] for row in self.weight_status()
            if row["state"] == "ready"
        ]

    # -- test folder mapping ----------------------------------------------

    def test_files(self, test_dir: Path | None) -> list[Path]:
        """Reproduce the notebook order: classes sorted, then file names sorted."""
        if not test_dir or not Path(test_dir).exists():
            return []
        files = []
        for class_dir in sorted(p for p in Path(test_dir).iterdir() if p.is_dir()):
            files.extend(
                p for p in sorted(class_dir.iterdir())
                if p.suffix.lower() in IMAGE_EXTENSIONS
            )
        return files


def _num(value) -> float | None:
    try:
        if value is None:
            return None
        if isinstance(value, str) and not value.strip():
            return None
        if pd.isna(value):
            return None
        return float(value)
    except (TypeError, ValueError):
        return None
