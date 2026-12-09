"""Small tests for the core logic: loading, confusion, McNemar, preprocessing."""
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from config import RESULTS_DIR, WEIGHTS_DIR
from data_store import ResultsStore, mcnemar_exact, verdict_from_counts, wilson_ci
from inference import preprocess_image

pytestmark = pytest.mark.skipif(
    not (RESULTS_DIR / "comparison_table.csv").exists(),
    reason="real results folder not available",
)


@pytest.fixture(scope="module")
def store():
    return ResultsStore(RESULTS_DIR, WEIGHTS_DIR)


def test_loads_all_models_and_predictions(store):
    assert store.errors == []
    assert len(store.models) == 20
    assert store.class_names == ["angular_leaf_spot", "bean_rust", "healthy"]
    assert store.y.shape == (1167,)
    assert store.y_test.shape == (128,)
    assert len(store.fold_of) == 1167 and (store.fold_of >= 0).all()


def test_recomputed_metrics_match_csv(store):
    for name in store.models:
        row = store.row(name)
        detail = store.metrics(name)
        assert abs(detail["cv"]["mean"] - float(row["CV acc % (mean)"])) < 0.05
        assert abs(detail["test"]["acc"] - float(row["Test acc %"])) < 0.05


def test_confusion_matrix_sums(store):
    detail = store.metrics("VGG16-BN")
    cv = np.array(detail["cv"]["confusion"])
    test = np.array(detail["test"]["confusion"])
    assert cv.sum() == 1167
    assert test.sum() == 128
    assert cv.shape == (3, 3)


def test_wilson_interval_is_sane():
    low, high = wilson_ci(125, 128)
    assert low < 125 / 128 * 100 < high
    assert 0 <= low <= high <= 100


def test_mcnemar_counts_discordant_pairs():
    right_a = np.array([True] * 10 + [False] * 2 + [True] * 5)
    right_b = np.array([False] * 10 + [True] * 2 + [True] * 5)
    result = mcnemar_exact(right_a, right_b)
    assert result["a_only"] == 10
    assert result["b_only"] == 2
    assert result["significant"] is True
    assert 0 <= result["p_value"] <= 1


def test_verdict_from_counts():
    assert verdict_from_counts(10, 2, 100, True) == {
        "winner": "a", "verdict": "clear_win", "margin_images": 8, "margin_points": 8.0,
    }
    assert verdict_from_counts(6, 4, 100, False)["verdict"] == "narrow_lead"
    assert verdict_from_counts(4, 4, 100, False)["verdict"] == "tie"
    assert verdict_from_counts(2, 9, 100, True)["winner"] == "b"


def test_model_detail_has_chart_series(store):
    detail = store.metrics("VGG16-BN")
    # Confidence histograms for both splits cover every image exactly once.
    for key in ("confidence", "confidence_test"):
        hist = detail[key]
        assert sum(hist["correct"]) + sum(hist["wrong"]) in (1167, 128)
    # ROC: one curve per class, AUCs sane, points down-sampled.
    roc = detail["roc"]["cv"]
    assert roc is not None and len(roc["per_class"]) == 3
    assert 0.5 <= roc["macro_auc"] <= 1.0
    for curve in roc["per_class"]:
        assert len(curve["fpr"]) == len(curve["tpr"]) <= 61
        assert curve["fpr"][0] == 0.0 and curve["fpr"][-1] == 1.0
    # Calibration bins partition the pooled OOF predictions.
    calib = detail["calibration"]
    assert calib is not None and sum(p["count"] for p in calib["points"]) == 1167
    assert 0 <= calib["ece"] <= 1


def test_compare_declares_a_winner(store):
    best = store.best_cv()
    other = next(name for name in store.models if name != best)
    result = store.compare(best, other)
    assert result["winner"] in ("a", "b", "tie")
    assert result["verdict"] in ("clear_win", "narrow_lead", "tie")
    total = sum(result["table"].values())
    assert total == 1167
    # Margin in points is exactly the discordant gap over n.
    expected = 100 * (result["table"]["a_only"] - result["table"]["b_only"]) / 1167
    assert abs(result["margin_points"] - expected) < 1e-6
    if result["winner"] == "a":
        assert result["winner_name"] == best
    assert result["a"]["name"] == best and result["b"]["name"] == other


def test_preprocessing_shape_and_normalisation():
    image = Image.new("RGB", (300, 200), color=(120, 130, 140))
    arr = preprocess_image(image)
    assert arr.shape == (3, 224, 224)
    assert arr.dtype == np.float32
    # A mid-grey pixel should stay in a reasonable range after normalisation.
    assert -3 < arr.mean() < 3
