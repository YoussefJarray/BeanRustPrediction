"""
FastAPI backend.

Run with:  uvicorn app:app --reload --port 8000   (from the backend/ folder)
"""
from __future__ import annotations

import io
import json
import os
import re
import shutil
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel

import config
from data_store import (
    JOINT_KEY,
    LATE_FUSION,
    N_AUGMENTED_IMAGES,
    N_UNIQUE_IMAGES,
    SINGLE_MODELS,
    ResultsStore,
    combine_probs,
)
from inference import InferenceEngine, InferenceUnavailable


# --------------------------------------------------------------------------
# App setup: load the results once, keep them in memory.
# --------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    store = ResultsStore(config.RESULTS_DIR, config.WEIGHTS_DIR)
    engine = InferenceEngine(config.WEIGHTS_DIR)
    app.state.store = store
    app.state.engine = engine

    print(f"[results] {config.RESULTS_DIR}")
    print(f"[weights] {config.WEIGHTS_DIR} ({len(store.ready_models())} model(s) ready for live inference)")
    for error in store.errors:
        print(f"[error] {error}")
    for warning in store.warnings:
        print(f"[warning] {warning}")
    yield


app = FastAPI(title="Leaf Lab", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def store() -> ResultsStore:
    return app.state.store


def engine() -> InferenceEngine:
    return app.state.engine


class CompareRequest(BaseModel):
    model_a: str
    model_b: str


class EnsembleRequest(BaseModel):
    models: list[str]
    method: str = "soft"


# --------------------------------------------------------------------------
# Results endpoints
# --------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"ok": not store().errors, "errors": store().errors}


@app.get("/api/meta")
def meta():
    s = store()
    assets = {
        name: f"/api/asset?name={name}"
        for name in (
            "augmentation_examples.png",
            "confusion_matrices_cv.png",
            "confusion_matrices_test.png",
            "failed_guesses.png",
        )
        if (s.dir / name).exists()
    }
    test_files = s.test_files(config.TEST_DIR)
    return {
        "results_dir": str(s.dir),
        "weights_dir": str(s.weights_dir),
        "classes": s.class_names,
        "n_pooled": int(len(s.y)),              # 1167 unique images (each appears once in 5-fold CV)
        "n_augmented": N_AUGMENTED_IMAGES,      # 10503 training images after 9x augmentation
        "n_unique": N_UNIQUE_IMAGES,            # 1167
        "n_test": int(len(s.y_test)),
        "n_folds": 5,
        "n_models": len(s.models),
        "best_cv": s.best_cv(),
        "points_per_test_image": round(100 / len(s.y_test), 2) if len(s.y_test) else 0,
        "test_dir": str(config.TEST_DIR) if config.TEST_DIR else None,
        "test_dir_ok": bool(config.TEST_DIR and test_files),
        "test_files_found": len(test_files),
        "assets": assets,
        "errors": s.errors,
        "warnings": s.warnings,
        "ready_models": s.ready_models(),
        "has_any_weights": bool(s.ready_models()),
    }


@app.get("/api/models")
def models():
    s = store()
    return {
        "models": [s.summary(name) for name in s.models],
        "best_cv": s.best_cv(),
        "classes": s.class_names,
        "errors": s.errors,
        "warnings": s.warnings,
    }


@app.get("/api/model")
def model_detail(name: str = Query(...)):
    s = store()
    if not s.has_model(name):
        raise HTTPException(404, f"Unknown model: {name}")
    return s.metrics(name)


@app.get("/api/confusion")
def confusion(model: str = Query(...), split: str = Query("cv")):
    s = store()
    if not s.has_model(model):
        raise HTTPException(404, f"Unknown model: {model}")
    detail = s.metrics(model)
    key = "test" if split == "test" else "cv"
    return {
        "model": model,
        "split": key,
        "classes": s.class_names,
        "matrix": detail[key]["confusion"],
    }


@app.post("/api/compare")
def compare(req: CompareRequest):
    try:
        return store().compare(req.model_a, req.model_b)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/ensemble")
def ensemble(req: EnsembleRequest):
    try:
        return store().ensemble(req.models, req.method)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/api/disagreement")
def disagreement():
    return store().disagreement_matrix()


@app.get("/api/hard-images")
def hard_images():
    return store().hard_images()


@app.get("/api/weights-status")
def weights_status():
    s = store()
    return {
        "models": s.weight_status(),
        "ready": s.ready_models(),
        "weights_dir": str(s.weights_dir),
        "has_any_weights": bool(s.ready_models()),
    }


# --------------------------------------------------------------------------
# Import exported fold weights (zip or a single .pt)
# --------------------------------------------------------------------------

WEIGHT_FILE_RE = re.compile(r"^(?P<key>.+)_fold[0-4]\.pt$")
MAX_IMPORT_BYTES = 4 * 1024 ** 3


def _expected_weight_keys() -> set[str]:
    return {name.replace("/", "_") for name in SINGLE_MODELS} | {JOINT_KEY}


def _save_weight_stream(weights_dir: Path, filename: str, source) -> None:
    destination = weights_dir / filename
    temporary = destination.with_name(destination.name + ".tmp")
    with open(temporary, "wb") as handle:
        shutil.copyfileobj(source, handle, length=1024 * 1024)
    os.replace(temporary, destination)


@app.post("/api/weights/import")
async def import_weights(file: UploadFile = File(...)):
    """Accept the ZIP produced by export_weights_colab.py, or one .pt file."""
    s = store()
    weights_dir = Path(s.weights_dir)
    weights_dir.mkdir(parents=True, exist_ok=True)

    payload = await file.read()
    if not payload:
        raise HTTPException(400, "The uploaded file is empty.")
    if len(payload) > MAX_IMPORT_BYTES:
        raise HTTPException(413, "The uploaded file is larger than 4 GB.")

    expected = _expected_weight_keys()
    saved: list[str] = []
    skipped: list[str] = []

    if zipfile.is_zipfile(io.BytesIO(payload)):
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            entries = [info for info in archive.infolist() if not info.is_dir()]
            total = sum(info.file_size for info in entries)
            if total > MAX_IMPORT_BYTES:
                raise HTTPException(413, "The ZIP expands to more than 4 GB.")
            for info in entries:
                filename = Path(info.filename).name
                match = WEIGHT_FILE_RE.match(filename)
                if not match or match.group("key") not in expected:
                    skipped.append(filename)
                    continue
                with archive.open(info) as source:
                    _save_weight_stream(weights_dir, filename, source)
                saved.append(filename)
    else:
        filename = Path(file.filename or "").name
        match = WEIGHT_FILE_RE.match(filename)
        if not match or match.group("key") not in expected:
            raise HTTPException(
                400,
                "Expected a .pt named <model>_fold0.pt ... _fold4.pt, or the ZIP "
                "created by export_weights_colab.py.",
            )
        _save_weight_stream(weights_dir, filename, io.BytesIO(payload))
        saved.append(filename)

    if not saved:
        raise HTTPException(
            400,
            "No usable weight file found. Expected names such as "
            "VGG16-BN_fold0.pt (or the export ZIP).",
        )

    return {
        "saved": sorted(saved),
        "skipped": skipped[:25],
        "ready": s.ready_models(),
        "weights_dir": str(weights_dir),
    }


# --------------------------------------------------------------------------
# Test-folder errors
# --------------------------------------------------------------------------

@app.get("/api/errors")
def errors(model: str = Query(...)):
    s = store()
    files = s.test_files(config.TEST_DIR)
    if not files or not config.TEST_DIR:
        return {"configured": False, "items": [], "model": model}

    predictions = s.test.get(model)
    if predictions is None:
        raise HTTPException(404, f"No test predictions for {model}")

    classes = s.class_names
    predicted = predictions.argmax(1)
    confidence = predictions.max(1)
    others_wrong = np.stack([
        s.test[other].argmax(1) != s.y_test
        for other in s.models
        if other in s.test and other != model
    ]).sum(0)

    items = []
    for index in range(min(len(files), len(s.y_test))):
        if predicted[index] == s.y_test[index]:
            continue
        items.append({
            "index": index,
            "url": f"/api/test-image?idx={index}",
            "true": classes[int(s.y_test[index])],
            "predicted": classes[int(predicted[index])],
            "confidence": round(float(confidence[index]), 4),
            "others_wrong": int(others_wrong[index]),
        })
    return {
        "configured": True,
        "model": model,
        "total_test": int(len(s.y_test)),
        "errors": len(items),
        "items": items,
    }


@app.get("/api/test-image")
def test_image(idx: int = Query(..., ge=0)):
    files = store().test_files(config.TEST_DIR)
    if not files or idx >= len(files):
        raise HTTPException(404, "Test image not found (is TEST_DIR set?)")
    return FileResponse(files[idx])


# --------------------------------------------------------------------------
# Assets (pre-rendered PNGs)
# --------------------------------------------------------------------------

@app.get("/api/asset")
def asset(name: str = Query(...)):
    path = (store().dir / name).resolve()
    if path.parent != store().dir or path.suffix.lower() not in config.ASSET_EXTENSIONS:
        raise HTTPException(404, "Asset not allowed")
    if not path.exists():
        raise HTTPException(404, "Asset not found")
    return FileResponse(path)


# --------------------------------------------------------------------------
# Live inference
# --------------------------------------------------------------------------

@app.post("/api/predict")
async def predict(
    files: list[UploadFile] = File(...),
    models: str = Form("[]"),
    gradcam: bool = Form(True),
):
    s = store()
    eng = engine()

    try:
        selected = json.loads(models)
        if isinstance(selected, str):
            selected = [selected]
    except json.JSONDecodeError:
        selected = [m.strip() for m in models.split(",") if m.strip()]

    if not selected:
        raise HTTPException(400, "Select at least one model.")

    # Read and validate the uploaded images once.
    images: list[Image.Image] = []
    image_names: list[str] = []
    warnings: list[str] = []
    for upload in files:
        try:
            data = await upload.read()
            images.append(Image.open(io.BytesIO(data)).convert("RGB"))
            image_names.append(upload.filename or f"image-{len(images)}")
        except Exception:                          # noqa: BLE001
            warnings.append(f"Ignored unreadable file: {upload.filename}")
    if not images:
        raise HTTPException(400, "No readable image was uploaded.")

    results, errors, raw = [], [], {}
    for name in selected:
        if not eng.can_run(name):
            errors.append({"model": name, "error": "Weights missing (need all 5 folds)."})
            continue
        try:
            pred = eng.predict(name, images, gradcam=gradcam)
        except InferenceUnavailable as exc:
            errors.append({"model": name, "error": str(exc)})
            continue
        except Exception as exc:                   # noqa: BLE001
            errors.append({"model": name, "error": f"{type(exc).__name__}: {exc}"})
            continue

        raw[name] = pred["probs"]
        rows = []
        for i in range(len(images)):
            row = _prediction_row(np.array(pred["probs"][i]),
                                  pred["attention"][i] if pred["attention"] else None)
            row["gradcam"] = pred["gradcam"][i]
            rows.append(row)
        results.append({"model": name, "per_image": rows})

    fusions = []
    for fusion_name, spec in LATE_FUSION.items():
        members = spec["members"]
        if not all(m in raw for m in members):
            continue
        probs = {m: np.array(raw[m]) for m in members}
        combined = combine_probs(members, probs, spec["method"], s.cv_weights())
        fusions.append({
            "model": fusion_name,
            "method": spec["method"],
            "members": members,
            "per_image": [_prediction_row(combined[i], None) for i in range(len(images))],
        })

    per_image = []
    for i in range(len(images)):
        predictions = [row["per_image"][i] for row in results]
        per_image.append({
            "disagreement": len({p["pred"] for p in predictions}) > 1,
            "uncertain": (
                len({p["pred"] for p in predictions}) > 1
                or any(p["confidence"] < 0.7 for p in predictions)
            ),
        })

    return {
        "classes": s.class_names,
        "images": [{"filename": name} for name in image_names],
        "models": results,
        "fusions": fusions,
        "per_image": per_image,
        "errors": errors,
        "warnings": warnings,
        "attention_labels": ["VGG16-BN", "ViT-B/16"],
    }


def _prediction_row(probs: np.ndarray, attention) -> dict:
    probs = np.asarray(probs)
    index = int(probs.argmax())
    return {
        "probs": [round(float(v), 6) for v in probs],
        "pred": index,
        "confidence": round(float(probs[index]), 6),
        "attention": attention,
    }


# --------------------------------------------------------------------------
# Frontend (built by Vite). API routes are declared above this mount.
# --------------------------------------------------------------------------

if (config.FRONTEND_DIST / "index.html").exists():
    app.mount("/", StaticFiles(directory=config.FRONTEND_DIST, html=True), name="frontend")
else:
    @app.get("/")
    def no_frontend():
        return JSONResponse({
            "message": "Frontend not built yet. Run 'npm install && npm run build' in frontend/, "
                       "or use 'npm run dev' for development.",
            "api": "/docs",
        })
