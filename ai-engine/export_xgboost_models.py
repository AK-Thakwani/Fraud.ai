"""Convert trusted serving XGBoost pickles to native JSON model files."""

from pathlib import Path

from model_artifacts import (
    URL_FEATURE_NAMES,
    export_native_fraud_model,
    export_native_xgboost_model,
)


if __name__ == "__main__":
    model_directory = Path(__file__).resolve().parent / "models"
    exports = [
        ("fraud_model", export_native_fraud_model(model_directory)),
        (
            "url_phishing_model",
            export_native_xgboost_model(
                model_directory,
                "url_phishing_model",
                expected_feature_names=URL_FEATURE_NAMES,
                expected_class_labels=(0, 1, 2, 3),
            ),
        ),
        ("message_model", export_native_xgboost_model(model_directory, "message_model")),
    ]
    for model_name, metadata in exports:
        print(
            f"Exported native {model_name} "
            f"(sha256={metadata['sha256']}, xgboost={metadata['exported_with']['xgboost']})."
        )
