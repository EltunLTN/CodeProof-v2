"""Train and save the reproducible CodeProof AI model."""

try:
    from .ml_model import EVALUATION_PATH, MODEL_PATH, train_model
except ImportError:
    from ml_model import EVALUATION_PATH, MODEL_PATH, train_model


if __name__ == "__main__":
    metrics = train_model(force=True)
    print(f"Saved model: {MODEL_PATH}")
    print(f"Saved evaluation: {EVALUATION_PATH}")
    print(f"Accuracy: {metrics['accuracy']:.4f}")
    print(f"Precision: {metrics['precision']:.4f}")
    print(f"Recall: {metrics['recall']:.4f}")
    print(f"F1-score: {metrics['f1_score']:.4f}")
    print("Confusion matrix:")
    for row in metrics["confusion_matrix"]:
        print("  ", row)
