"""
Live inference. torch/timm are imported lazily so the rest of the app still
works when they are not installed or no fine-tuned weights exist yet.

Weights are loaded one fold at a time and released after use, which keeps
memory low on a laptop (a VGG16-BN fold is ~550 MB).
"""
from __future__ import annotations

import base64
import gc
import io
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from data_store import JOINT_KEY, JOINT_NAME, SINGLE_MODELS

try:  # optional at runtime: predictions-only mode still works without torch
    import torch
    import torch.nn as nn
    import timm

    HAS_TORCH = True
except Exception:                                  # noqa: BLE001
    HAS_TORCH = False


MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
IMAGE_SIZE = 224


class InferenceUnavailable(RuntimeError):
    """Raised when a model cannot be run (missing weights, torch, ...)."""


# --------------------------------------------------------------------------
# Preprocessing: exactly the protocol described in the project notes.
# --------------------------------------------------------------------------

def preprocess_image(image: Image.Image) -> np.ndarray:
    """PIL image -> float32 array of shape (3, 224, 224), normalised."""
    image = ImageOps.exif_transpose(image).convert("RGB")
    image = image.resize((IMAGE_SIZE, IMAGE_SIZE), Image.BILINEAR)   # no aspect ratio
    arr = np.asarray(image).astype(np.float32) / 255.0
    arr = (arr - MEAN) / STD
    return np.transpose(arr, (2, 0, 1))                              # HWC -> CHW


def preprocess_batch(images: list[Image.Image]) -> "torch.Tensor":
    if not HAS_TORCH:
        raise InferenceUnavailable("torch is not installed")
    arr = np.stack([preprocess_image(img) for img in images])
    return torch.from_numpy(arr)


# --------------------------------------------------------------------------
# Joint attention model (copy of the notebook definition)
# --------------------------------------------------------------------------

if HAS_TORCH:
    class JointNet(nn.Module):
        def __init__(s, names, h=256, p=.3):
            super().__init__()
            s.bb = nn.ModuleList()
            for n in names:
                m = timm.create_model(SINGLE_MODELS[n], pretrained=False)
                m.reset_classifier(0)
                s.bb.append(m)
            # num_features is not always the real output width: timm's VGG16-BN
            # returns its 4096-d pre_logits output but reports num_features=512
            # once the classifier is removed. Probe the actual width so the
            # projections match the exported state_dict (4096 + 768 here).
            dims = []
            for b in s.bb:
                was_training = b.training
                b.eval()
                with torch.no_grad():
                    dims.append(b(torch.zeros(1, 3, IMAGE_SIZE, IMAGE_SIZE)).shape[1])
                b.train(was_training)
            s.proj = nn.ModuleList([
                nn.Sequential(nn.LayerNorm(d), nn.Linear(d, h), nn.GELU()) for d in dims
            ])
            s.score = nn.Linear(h, 1)
            s.head = nn.Sequential(nn.Dropout(p), nn.Linear(h, 3))

        def forward(s, x, return_att=False):
            z = torch.stack([pj(b(x)) for b, pj in zip(s.bb, s.proj)], 1)   # B, M, h
            a = torch.softmax(s.score(torch.tanh(z)).squeeze(-1), 1)        # B, M
            out = s.head((a.unsqueeze(-1) * z).sum(1))
            return (out, a) if return_att else out
else:  # pragma: no cover - only when torch is missing
    JointNet = None


def _unwrap_state(state: dict) -> dict:
    """Accept raw state_dict, Lightning checkpoints or DataParallel wrappers."""
    if isinstance(state, dict):
        for key in ("state_dict", "model_state_dict", "model"):
            if key in state and isinstance(state[key], dict):
                state = state[key]
                break
    return {k[len("module."):] if k.startswith("module.") else k: v for k, v in state.items()}


def _jet(cam: np.ndarray) -> np.ndarray:
    """Tiny jet colormap, so we do not need matplotlib."""
    r = np.clip(1.5 - np.abs(4 * cam - 3), 0, 1)
    g = np.clip(1.5 - np.abs(4 * cam - 2), 0, 1)
    b = np.clip(1.5 - np.abs(4 * cam - 1), 0, 1)
    return np.stack([r, g, b], axis=-1)


class InferenceEngine:
    def __init__(self, weights_dir: Path):
        self.weights_dir = Path(weights_dir)
        self.device = torch.device("cuda" if HAS_TORCH and torch.cuda.is_available() else "cpu")

    # -- weights -----------------------------------------------------------

    def weight_path(self, name: str, fold: int) -> Path:
        key = JOINT_KEY if name == JOINT_NAME else name.replace("/", "_")
        return self.weights_dir / f"{key}_fold{fold}.pt"

    def folds_present(self, name: str) -> list[int]:
        if name not in SINGLE_MODELS and name != JOINT_NAME:
            return []
        return [k for k in range(5) if self.weight_path(name, k).exists()]

    def can_run(self, name: str) -> bool:
        return HAS_TORCH and len(self.folds_present(name)) == 5

    # -- model building ----------------------------------------------------

    def _build(self, name: str):
        if name == JOINT_NAME:
            return JointNet(["VGG16-BN", "ViT-B/16"])
        return timm.create_model(SINGLE_MODELS[name], pretrained=False, num_classes=3)

    # -- prediction --------------------------------------------------------

    def predict(self, name: str, images: list[Image.Image], gradcam: bool = False) -> dict:
        if not HAS_TORCH:
            raise InferenceUnavailable("torch/timm is not installed")
        if not self.can_run(name):
            raise InferenceUnavailable(f"All 5 weight files are needed for {name}")

        batch = preprocess_batch(images)
        probs_sum = None
        attentions = []

        for fold in range(5):
            module = self._build(name)
            state = torch.load(self.weight_path(name, fold), map_location="cpu")
            module.load_state_dict(_unwrap_state(state))
            module.to(self.device).eval()

            with torch.no_grad():
                with torch.autocast("cuda", dtype=torch.float16) if self.device.type == "cuda" else _nullcontext():
                    if name == JOINT_NAME:
                        logits, att = module(batch.to(self.device), return_att=True)
                        attentions.append(att.float().cpu().numpy())
                    else:
                        logits = module(batch.to(self.device))
                    probs = torch.softmax(logits.float(), dim=1).cpu().numpy()

            probs_sum = probs if probs_sum is None else probs_sum + probs
            del module, state
            gc.collect()
            if self.device.type == "cuda":
                torch.cuda.empty_cache()

        probs = probs_sum / 5.0
        result = {
            "model": name,
            "probs": [[round(float(v), 6) for v in row] for row in probs],
            "attention": (
                [[round(float(v), 4) for v in row] for row in np.mean(attentions, axis=0)]
                if attentions else None
            ),
            "gradcam": [None] * len(images),
        }

        if gradcam and name == "VGG16-BN":
            try:
                result["gradcam"] = self._gradcam_overlays(images, probs.argmax(1), batch)
            except Exception:                       # noqa: BLE001 - optional feature
                result["gradcam"] = [None] * len(images)
        return result

    def _gradcam_overlays(self, images, classes, batch) -> list[str | None]:
        """Grad-CAM on the last convolution of VGG16-BN. Optional, fails silently."""
        module = self._build("VGG16-BN")
        module.load_state_dict(_unwrap_state(torch.load(self.weight_path("VGG16-BN", 0), map_location="cpu")))
        module.to(self.device).eval()

        target = None
        for layer in module.modules():
            if isinstance(layer, nn.Conv2d):
                target = layer
        if target is None:
            return [None] * len(images)

        outputs = []
        for index, image in enumerate(images):
            x = batch[index:index + 1].clone().to(self.device).requires_grad_(True)
            store = {}
            handle = target.register_forward_hook(lambda _m, _i, out: store.__setitem__("act", out))
            logits = module(x)
            grads = torch.autograd.grad(logits[0, int(classes[index])], store["act"])[0]
            handle.remove()

            weights = grads.mean(dim=(2, 3), keepdim=True)
            cam = torch.relu((weights * store["act"]).sum(dim=1, keepdim=True))[0, 0]
            cam = cam.detach().cpu().numpy()
            cam = (cam - cam.min()) / (cam.max() + 1e-8)

            cam_img = Image.fromarray((cam * 255).astype(np.uint8)).resize(
                (IMAGE_SIZE, IMAGE_SIZE), Image.BILINEAR
            )
            cam = np.asarray(cam_img).astype(np.float32) / 255.0
            base = np.asarray(
                image.convert("RGB").resize((IMAGE_SIZE, IMAGE_SIZE), Image.BILINEAR)
            ).astype(np.float32) / 255.0
            overlay = np.clip(0.55 * base + 0.45 * _jet(cam), 0, 1)
            buffer = io.BytesIO()
            Image.fromarray((overlay * 255).astype(np.uint8)).save(buffer, "PNG")
            outputs.append("data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode())

        del module
        gc.collect()
        return outputs


class _nullcontext:
    def __enter__(self):
        return None

    def __exit__(self, *args):
        return False
