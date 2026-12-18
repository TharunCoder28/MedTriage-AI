"""Scikit-learn + XGBoost + SHAP ML pipeline for synthetic clinical triage demonstration."""
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import GridSearchCV, train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from xgboost import XGBClassifier
import shap

DATASET_PATH = Path(__file__).parent / "data" / "synthetic_triage_dataset.csv"
MODEL_DIR = Path(__file__).parent / "artifacts"

SYMPTOM_COLS = [
    "fever",
    "headache",
    "cough",
    "chest_pain",
    "breathing_difficulty",
    "fatigue",
    "nausea",
    "vomiting",
    "abdominal_pain",
    "dizziness",
    "joint_pain",
    "skin_rash",
]

FEATURE_COLS = SYMPTOM_COLS + [
    "duration_days",
    "severity_level",
    "onset_sudden",
    "age",
    "comorbidity_count",
    "cardiopulm_pair",
    "symptom_burden",
]

LABEL_MAP = {"LOW": 0, "MODERATE": 1, "ELEVATED": 2}


def load_and_engineer_features(csv_path: Path = DATASET_PATH):
    df = pd.read_csv(csv_path).dropna()
    df["cardiopulm_pair"] = (df["chest_pain"] & df["breathing_difficulty"]).astype(int)
    df["symptom_burden"] = df[SYMPTOM_COLS].sum(axis=1)
    X = df[FEATURE_COLS]
    y = df["risk_category"].map(LABEL_MAP)
    return X, y


def train_and_evaluate():
    X, y = load_and_engineer_features()
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, random_state=42, stratify=y
    )

    models = {
        "logistic_regression": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1000, C=1.0, random_state=42)),
        ]),
        "random_forest": GridSearchCV(
            RandomForestClassifier(random_state=42),
            param_grid={"n_estimators": [100, 200], "max_depth": [5, 8]},
            cv=3,
            n_jobs=-1,
        ),
        "xgboost": XGBClassifier(
            n_estimators=150,
            max_depth=4,
            learning_rate=0.08,
            subsample=0.9,
            eval_metric="mlogloss",
            random_state=42,
        ),
    }

    reports = {}
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    for name, model in models.items():
        model.fit(X_train, y_train)
        preds = model.predict(X_test)
        probs = model.predict_proba(X_test)
        reports[name] = {
            "accuracy": float(accuracy_score(y_test, preds)),
            "macro_precision": float(precision_score(y_test, preds, average="macro")),
            "macro_recall": float(recall_score(y_test, preds, average="macro")),
            "macro_f1": float(f1_score(y_test, preds, average="macro")),
            "roc_auc_ovr": float(roc_auc_score(y_test, probs, multi_class="ovr")),
            "confusion_matrix": confusion_matrix(y_test, preds).tolist(),
            "classification_report": classification_report(y_test, preds, output_dict=True),
        }
        joblib.dump(model, MODEL_DIR / f"{name}.joblib")

    # Fit TreeSHAP explainer on trained XGBoost model
    xgb_model = models["xgboost"]
    explainer = shap.TreeExplainer(xgb_model)
    shap_values = explainer.shap_values(X_test.iloc[:20])
    joblib.dump(explainer, MODEL_DIR / "shap_explainer.joblib")
    return reports, shap_values


if __name__ == "__main__":
    results, _ = train_and_evaluate()
    for model_name, metrics in results.items():
        print(f"{model_name}: accuracy={metrics['accuracy']:.4f}, f1={metrics['macro_f1']:.4f}")
