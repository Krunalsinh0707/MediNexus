"""No database imports or clinical side effects. Single local worker at a time."""
import fcntl
import json
import math
import os
from pathlib import Path
import stat
import subprocess
import tempfile

from .artifacts import ResearchUnavailable, protected_path, verify_model
from .trust import FEATURES
from .validation import OPTIONAL, validate_features, validate_schema

TIMEOUT_SECONDS = 20
MAX_WIRE_BYTES = 4096
PUBLIC_CODES = {
    'ARTIFACT_UNAVAILABLE', 'ARTIFACT_INTEGRITY_FAILURE', 'ARTIFACT_UNTRUSTED',
    'DEPENDENCY_INCOMPATIBILITY', 'WORKER_UNAVAILABLE', 'WORKER_TIMEOUT',
    'WORKER_PROTOCOL_INVALID', 'WORKER_BUSY', 'MODEL_STRUCTURE_INVALID',
    'RESEARCH_INFERENCE_DISABLED', 'CONFIGURATION_INVALID',
}
DISCLAIMER = 'RESEARCH PROTOTYPE ONLY. Not clinically validated for screening, diagnosis, reassurance, or treatment decisions. Requires doctor review.'


def enabled():
    value = os.getenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', 'false')
    if value not in {'true', 'false'}:
        raise ResearchUnavailable('CONFIGURATION_INVALID')
    return value == 'true'


def artifact_root():
    root = os.getenv('HMS_RESEARCH_ML_ARTIFACT_ROOT')
    if not root:
        raise ResearchUnavailable('ARTIFACT_UNAVAILABLE')
    return root


def invoke_worker(root, slug, features=None):
    interpreter = os.getenv('HMS_RESEARCH_ML_PYTHON')
    if not interpreter or not Path(interpreter).is_absolute():
        raise ResearchUnavailable('WORKER_UNAVAILABLE')
    # Require an isolated environment and non-writable, owner-controlled code paths.
    try:
        executable = Path(interpreter)
        if not (executable.parent.parent / 'pyvenv.cfg').is_file():
            raise OSError()
        for target in (executable.parent, executable.resolve()):
            for part in [target, *target.parents]:
                info = part.lstat()
                if (stat.S_ISLNK(info.st_mode) or info.st_uid not in {0, os.getuid()}
                        or info.st_mode & 0o022):
                    raise OSError()
    except OSError:
        raise ResearchUnavailable('WORKER_UNAVAILABLE') from None
    # Explicit operator configuration only; not a request-supplied executable.
    request = {'model_slug': slug}
    if features is not None:
        request['features'] = features
    raw = json.dumps(request, allow_nan=False).encode()
    if len(raw) > MAX_WIRE_BYTES:
        raise ResearchUnavailable('WORKER_PROTOCOL_INVALID')
    try:
        root = protected_path(root, directory=True)
        lockfd = os.open(root / '.worker.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        with os.fdopen(lockfd, 'wb') as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise ResearchUnavailable('WORKER_BUSY') from None
            # File-size RLIMIT in worker bounds output even if the protocol fails.
            with tempfile.TemporaryFile() as output:
                result = subprocess.run(
                    [interpreter, '-I', str(Path(__file__).with_name('worker.py')), str(root)],
                    input=raw, stdout=output, stderr=subprocess.DEVNULL,
                    timeout=TIMEOUT_SECONDS, check=False, cwd='/',
                    env={'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'OMP_NUM_THREADS': '1',
                         'OPENBLAS_NUM_THREADS': '1', 'MKL_NUM_THREADS': '1', 'PYTHONNOUSERSITE': '1'},
                )
                output.seek(0)
                response = output.read(MAX_WIRE_BYTES + 1)
        if result.returncode or len(response) > MAX_WIRE_BYTES:
            raise ResearchUnavailable('WORKER_UNAVAILABLE')
        data = json.loads(response)
        if isinstance(data, dict) and set(data) == {'error'} and data['error'] in PUBLIC_CODES:
            raise ResearchUnavailable(data['error'])
        if features is None:
            if (not isinstance(data, dict) or set(data) != {'ready'}
                    or data['ready'] is not True):
                raise ValueError()
        elif (not isinstance(data, dict) or set(data) != {'probability'}
              or type(data['probability']) not in (int, float)
              or not math.isfinite(data['probability']) or not 0 <= data['probability'] <= 1):
            raise ValueError()
        return data
    except subprocess.TimeoutExpired:
        # subprocess.run kills and reaps its child on timeout.
        raise ResearchUnavailable('WORKER_TIMEOUT') from None
    except (ValueError, TypeError):
        raise ResearchUnavailable('WORKER_PROTOCOL_INVALID') from None
    except OSError:
        raise ResearchUnavailable('WORKER_UNAVAILABLE') from None


def model_status(slug):
    state = {'enabled': False, 'status': 'ARTIFACT_UNAVAILABLE', 'reason': '', 'artifact_verified': False}
    try:
        is_enabled = enabled()
        docs, _ = verify_model(artifact_root(), slug)
        validate_schema(slug, docs['feature_schema'])
        state['artifact_verified'] = True
        if not is_enabled:
            raise ResearchUnavailable('RESEARCH_INFERENCE_DISABLED')
        invoke_worker(artifact_root(), slug)
        state.update(enabled=True, status='READY', reason='Ready for research inference only.')
    except ResearchUnavailable as exc:
        state.update(status=exc.code, reason=exc.code.replace('_', ' ').capitalize())
    return state


def status():
    models = {slug: model_status(slug) for slug in FEATURES}
    try:
        flag = enabled()
    except ResearchUnavailable:
        flag = False
    return {'backend_implemented': True, 'research_inference_enabled': flag,
            'research_only': True, 'clinically_validated': False,
            'inference_available': any(m['enabled'] for m in models.values()),
            'reason': 'Research inference is gated; inspect per-model status.', 'models': models}


def predict(slug, features):
    if not enabled():
        raise ResearchUnavailable('RESEARCH_INFERENCE_DISABLED')
    validate_features(slug, features)
    docs, _ = verify_model(artifact_root(), slug)
    validate_schema(slug, docs['feature_schema'])
    p = invoke_worker(artifact_root(), slug, features)['probability']
    meta, evaluation = docs['metadata'], docs['evaluation']
    threshold = evaluation['held_out_test_metrics']['threshold']
    limitations = list(evaluation['limitations'])
    if slug == 'diabetes':
        limitations += ['Held-out recall is 50%; negative results cannot provide clinical reassurance.',
                        'No external clinical validation; limited generalizability. No ethnicity is collected or inferred.',
                        'A five-year onset horizon is not established by verified original source documentation.']
    return {'model_slug': slug, 'model_version': meta['version'], 'probability': p,
            'predicted_class': int(p >= threshold), 'threshold_used': threshold,
            'imputed_optional_features': [n for n in OPTIONAL[slug] if features[n] is None],
            'artifact_sha256': meta['pipeline_sha256'], 'research_only': True,
            'clinically_validated': False, 'requires_doctor_review': True,
            'target_definition': (docs['feature_schema']['target']['definition'] if slug == 'heart'
                                  else 'Binary diabetes dataset class in the restricted NIDDK Pima source cohort; no verified prediction horizon.'),
            'limitations': limitations, 'disclaimer': DISCLAIMER}


def admin_models():
    models = []
    for slug, color in [('diabetes', '#0F9D8A'), ('heart', '#EF4444')]:
        state = model_status(slug)
        entry = {'name': 'Diabetes Classifier' if slug == 'diabetes' else 'Cardiac Risk Classifier',
                 'model_slug': slug, 'algorithm': None, 'accuracy': None, 'precision': None,
                 'recall': None, 'f1_score': None, 'auc_roc': None, 'lastTrained': None,
                 'color': color, 'status': 'Research Inference Unavailable',
                 'inference_status': state['status'], 'artifact_verified': state['artifact_verified'],
                 'research_only': True, 'clinically_validated': False,
                 'validation_status': 'clinical_validation_unavailable'}
        if state['artifact_verified']:
            try:
                docs, _ = verify_model(artifact_root(), slug)
                m, ev = docs['metadata'], docs['evaluation']['held_out_test_metrics']
                entry.update(name=m['name'], algorithm=m['algorithm'], model_version=m['version'],
                             lastTrained=m['lastTrained'], validation_status=m['validation_status'],
                             dataset_provenance=m['dataset_provenance'], limitations=docs['evaluation']['limitations'],
                             evaluation_metrics=ev, test_sample_count=ev['test_sample_count'],
                             brier_score=ev['brier_score'], ece_10_bin=ev['ece_10_bin'])
                for k in ('accuracy', 'precision', 'recall', 'f1_score', 'auc_roc'):
                    entry[k] = round(ev[k] * 100, 1)
                entry['status'] = ('Research-Only (Ready)' if state['enabled'] else
                                   'Research-Only (Disabled)' if state['status'] == 'RESEARCH_INFERENCE_DISABLED'
                                   else 'Research Inference Unavailable')
            except ResearchUnavailable:
                entry['artifact_verified'] = False
        models.append(entry)
    for title, color in [('Hypertension Predictor', '#F59E0B'), ('CBC Pattern Analyzer', '#6366F1')]:
        models.append({'name': title, 'algorithm': None, 'accuracy': None, 'precision': None,
                       'recall': None, 'f1_score': None, 'auc_roc': None, 'lastTrained': None,
                       'status': 'Deterministic Rules / Deferred', 'color': color,
                       'clinically_validated': False})
    return {'models': models}
