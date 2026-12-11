"""One bounded inference operation. Invoked with isolated Python (-I)."""
import io
import json
from pathlib import Path
import resource
import sys

# Fixed repository-owned code, never from a request or working directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from src.research_ml.artifacts import ResearchUnavailable, verify_model
from src.research_ml.trust import DEPENDENCIES, FEATURES
from src.research_ml.validation import validate_features, validate_schema


def check_dependencies():
    from importlib.metadata import version, PackageNotFoundError
    try:
        compatible = all(version(k) == v for k, v in DEPENDENCIES.items())
    except PackageNotFoundError:
        compatible = False
    if sys.version_info[:2] != (3, 13) or not compatible:
        raise ResearchUnavailable('DEPENDENCY_INCOMPATIBILITY')


def validate_model(model, slug):
    from sklearn.pipeline import Pipeline
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.linear_model import LogisticRegression
    import numpy as np
    expected = Pipeline if slug == 'heart' else CalibratedClassifierCV
    if type(model) is not expected or not np.array_equal(model.classes_, [0, 1]):
        raise ResearchUnavailable('MODEL_STRUCTURE_INVALID')
    if list(model.feature_names_in_) != FEATURES[slug]:
        raise ResearchUnavailable('MODEL_STRUCTURE_INVALID')
    if slug == 'heart' and type(model.named_steps.get('clf')) is not LogisticRegression:
        raise ResearchUnavailable('MODEL_STRUCTURE_INVALID')
    if slug == 'diabetes':
        if model.method != 'sigmoid' or not model.calibrated_classifiers_:
            raise ResearchUnavailable('MODEL_STRUCTURE_INVALID')
        for calibrated in model.calibrated_classifiers_:
            estimator = calibrated.estimator
            if type(estimator) is not Pipeline or type(estimator.named_steps.get('clf')) is not LogisticRegression:
                raise ResearchUnavailable('MODEL_STRUCTURE_INVALID')


def operation(root, request):
    check_dependencies()
    if not isinstance(request, dict) or set(request) not in ({'model_slug'}, {'model_slug', 'features'}):
        raise ResearchUnavailable('WORKER_PROTOCOL_INVALID')
    slug = request['model_slug']
    docs, pipeline = verify_model(root, slug)
    validate_schema(slug, docs['feature_schema'])
    import joblib
    import numpy as np
    import pandas as pd
    import warnings
    from sklearn.exceptions import InconsistentVersionWarning
    with warnings.catch_warnings():
        warnings.simplefilter('error', InconsistentVersionWarning)
        model = joblib.load(io.BytesIO(pipeline))
    validate_model(model, slug)
    # A status probe verifies deserialization and estimator structure.
    if 'features' not in request:
        return {'ready': True}
    data = validate_features(slug, request['features'])
    frame = pd.DataFrame([[np.nan if data[n] is None else data[n] for n in FEATURES[slug]]], columns=FEATURES[slug])
    probabilities = np.asarray(model.predict_proba(frame))
    if (probabilities.shape != (1, 2) or not np.isfinite(probabilities).all()
            or (probabilities < 0).any() or (probabilities > 1).any()
            or not np.isclose(probabilities.sum(), 1.0, atol=1e-8)):
        raise ResearchUnavailable('MODEL_STRUCTURE_INVALID')
    return {'probability': float(probabilities[0, 1])}


def main():
    resource.setrlimit(resource.RLIMIT_FSIZE, (16384, 16384))
    resource.setrlimit(resource.RLIMIT_CPU, (15, 15))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_AS, (2 * 1024**3, 2 * 1024**3))
    try:
        raw = sys.stdin.buffer.read(4097)
        if len(raw) > 4096:
            raise ResearchUnavailable('WORKER_PROTOCOL_INVALID')
        result = operation(sys.argv[1], json.loads(raw))
    except ResearchUnavailable as exc:
        result = {'error': exc.code}
    except Exception:
        result = {'error': 'WORKER_UNAVAILABLE'}
    sys.stdout.write(json.dumps(result, allow_nan=False))


if __name__ == '__main__':
    main()
