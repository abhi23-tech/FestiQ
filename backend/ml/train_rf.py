"""Train a scikit-learn RandomForestRegressor on clearly labeled SIMULATED winter carnival queue data
and export the fitted tree ensemble to backend/src/rf_model.json for zero-bloat pure-Python Lambda inference.
"""
import json
import math
from pathlib import Path

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

FEATURES = [
    "queue_length",
    "active_counters",
    "service_mean",
    "arrival_rate_per_min",
    "cancel_rate",
]


def simulate_wait(queue_length, active_counters, service_mean, arrival_rate, cancel_rate, rng):
    """Physics-informed synthetic simulator for festival queue wait times (minutes)."""
    effective_ahead = max(0.0, queue_length * (1.0 - cancel_rate * 0.85))
    counters = max(1, int(active_counters))
    # Simulate FIFO counter assignment with slight variability
    work = [0.0] * counters
    whole = int(math.floor(effective_ahead))
    frac = effective_ahead - whole
    for _ in range(whole):
        idx = work.index(min(work))
        work[idx] += service_mean * float(rng.normal(1.0, 0.12))
    if frac > 0:
        idx = work.index(min(work))
        work[idx] += service_mean * frac
    base_wait = max(0.0, min(work))
    # Mild congestion penalty when arrival rate exceeds instantaneous throughput
    service_rate = counters / max(0.5, service_mean)
    pressure = max(0.0, arrival_rate - service_rate) * 1.8
    noise = float(rng.normal(0.0, 0.45 + 0.04 * base_wait))
    return max(0.0, base_wait + pressure + noise)


def generate_dataset(n_rows=2400, seed=42):
    rng = np.random.default_rng(seed)
    rows = []
    targets = []
    for _ in range(n_rows):
        q_len = int(rng.integers(0, 26))
        counters = int(rng.choice([1, 2, 3], p=[0.55, 0.35, 0.10]))
        mean = float(rng.uniform(1.2, 4.5))
        arr = float(rng.uniform(0.05, 1.4))
        cancel = float(rng.uniform(0.0, 0.25))
        wait = simulate_wait(q_len, counters, mean, arr, cancel, rng)
        rows.append([q_len, counters, round(mean, 3), round(arr, 3), round(cancel, 3)])
        targets.append(round(wait, 3))
    return np.array(rows, dtype=float), np.array(targets, dtype=float)


def export_tree(estimator):
    tree = estimator.tree_
    return {
        "l": tree.children_left.tolist(),
        "r": tree.children_right.tolist(),
        "f": tree.feature.tolist(),
        "t": [round(float(x), 4) for x in tree.threshold.tolist()],
        "v": [round(float(x[0][0]), 3) for x in tree.value.tolist()],
    }


def main():
    X, y = generate_dataset(n_rows=2400, seed=42)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    model = RandomForestRegressor(
        n_estimators=20,
        max_depth=7,
        min_samples_leaf=4,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)
    preds = model.predict(X_test)

    mae = float(mean_absolute_error(y_test, preds))
    rmse = float(math.sqrt(mean_squared_error(y_test, preds)))
    r2 = float(r2_score(y_test, preds))

    artifact = {
        "modelType": "RandomForestRegressor",
        "library": "scikit-learn",
        "trainingData": "simulated",
        "disclaimer": "Trained exclusively on synthetic winter-carnival queue snapshots (not real festival history).",
        "features": FEATURES,
        "nEstimators": len(model.estimators_),
        "maxDepth": 7,
        "metrics": {
            "maeMinutes": round(mae, 3),
            "rmseMinutes": round(rmse, 3),
            "r2": round(r2, 4),
            "trainRows": int(len(X_train)),
            "testRows": int(len(X_test)),
        },
        "bounds": {
            "queue_length": [0, 30],
            "active_counters": [1, 3],
            "service_mean": [0.8, 6.0],
            "arrival_rate_per_min": [0.0, 2.0],
            "cancel_rate": [0.0, 0.4],
        },
        "trees": [export_tree(est) for est in model.estimators_],
    }

    out_path = Path(__file__).resolve().parent.parent / "src" / "rf_model.json"
    out_path.write_text(json.dumps(artifact, separators=(",", ":")), encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024
    print(f"Saved {out_path} ({size_kb:.1f} KB)")
    print(f"Held-out SIMULATED test metrics: MAE={mae:.3f} min, RMSE={rmse:.3f} min, R2={r2:.4f}")


if __name__ == "__main__":
    main()
