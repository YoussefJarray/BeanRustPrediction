# Leaf Lab

A local dashboard for the bean leaf classifier. Browse 20 models, compare their scores,
build ensembles, and test your own leaf photos — everything runs on your machine.

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite_6-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-000000?style=flat-square)
![Local](https://img.shields.io/badge/runs-100%25_local-10b981?style=flat-square)

![Overview](docs/overview.png)

## Quick start

You need **Python 3.10+** and **Node.js 18+**.

1. Copy `.env.example` to `.env` and set `RESULTS_DIR` to the folder containing
   `comparison_table.csv`, `all_predictions.npz` and the fold files.
2. Double-click **`run.bat`**.
3. Open <http://localhost:8000>.

`run.bat` creates the virtual environment, installs missing Python and npm packages,
builds the frontend and starts the server. The window always stays open, even after an
error.

For development with hot reload:

```bat
run.bat dev
```

Backend on `:8000`, Vite on `:5173`.

<details>
<summary>Manual start</summary>

```bat
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd frontend && npm.cmd install && npm.cmd run build && cd ..
.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --app-dir backend
```

</details>

## Pages

The sidebar follows the workflow in four numbered sections — **01 Explorer** (results),
**02 Comparer & décider** (verdicts), **03 Essayer** (your images), **04 Comprendre** (method):

| Page | Route | What it does |
| --- | --- | --- |
| **Model leaderboard** | `/` | Champion banner + podium, rank, CV vs test accuracy, training time and parameter count |
| **Inspect a model** | `/model?name=` | Per-fold bars with mean, CV vs test with error bars, per-class P/R/F1 chart, confusion matrices, confidence histogram, ROC curves, calibration, position among all models |
| **Head-to-head** | `/compare` | Verdict banner (winner, margin in images/points, exact McNemar), A-vs-B scoreboard, 1,167-image composition, discordant tug-of-war |
| **Build an ensemble** | `/ensembles` | Live ensemble builder, verdict vs the best single model, per-fold ensemble-vs-best chart |
| **Disagreement & hard cases** | `/compare` (3rd tab) | Disagreement matrix, top disagreeing pairs, images almost every model misses |
| **Test your images** | `/predict` | Run models on JPG/PNG photos, Grad-CAM, CSV export |
| **Error gallery** | `/errors` | Misclassified test images (needs `TEST_DIR`; flagged in the sidebar until configured) |
| **Method & limits** | `/about` | Pipeline, definitions and caveats |

Old short routes (`/lab`, `/models`, `/test`, …) redirect to the canonical ones above.

The interface is in French by default with an EN/FR toggle, and follows the system
light/dark theme.

## Testing your own image

This is the only feature that needs model weights. The training notebook saved
predictions, not `state_dict`s, so export the folds first with
[`export_weights_colab.py`](export_weights_colab.py) in Colab.

Then either:

- drop the exported ZIP into **Tester une image → Importer des poids**, or
- copy the `.pt` files into `results/weights/`.

```
VGG16-BN_fold0.pt ... VGG16-BN_fold4.pt
JOINT_VGG16-BN_ViT-B_16_fold0.pt ... _fold4.pt
```

A model is enabled only when **all 5 folds** are present. Partial weights show a warning
and stay disabled. Late-fusion models are recomputed from their members; frozen-feature
hybrids are *predictions only* in this version.

## Where the numbers come from

- Every figure is read from the result files, never hard-coded.
- CV accuracy is the primary ranking. Test accuracy is always shown with a Wilson 95% CI.
- The test set has 128 images, so one image is worth **0.78 point**.
- On startup the backend recomputes the metrics and warns if they drift from
  `comparison_table.csv`.

## Project layout

```
web-dashboard/
├─ run.bat                   one-click launcher
├─ export_weights_colab.py   Colab cell to export fold weights
├─ backend/
│  ├─ app.py                 FastAPI routes + static frontend
│  ├─ config.py              settings from .env
│  ├─ data_store.py          metrics, McNemar, ensembles, weights status
│  ├─ inference.py           preprocessing, timm models, JointNet, Grad-CAM
│  └─ tests/test_core.py     pytest suite
└─ frontend/
   ├─ src/pages/             Overview, ModelDetail, Lab, Predict, Errors, About
   └─ src/ui.jsx             shared shadcn-style components
```

## API

| Route | Purpose |
| --- | --- |
| `GET /api/meta` | counts, classes, folders, pre-rendered assets |
| `GET /api/models` | leaderboard data |
| `GET /api/model?name=` | full detail for one model |
| `POST /api/compare` | 2×2 table + exact McNemar |
| `POST /api/ensemble` | ensemble scores + McNemar vs best single model |
| `GET /api/weights-status` | folds found per model |
| `POST /api/predict` | multipart images + models → probabilities |
| `GET /api/errors?model=` | misclassified test images (needs `TEST_DIR`) |

Model names contain `/`, `+`, `(` and spaces, so they are always passed as query
parameters.

## Tests

```bat
.venv\Scripts\python.exe -m pytest backend\tests -q
```

No cloud, no database, no login. Just local files.
