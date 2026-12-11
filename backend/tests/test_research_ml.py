"""Offline boundary tests; actual trusted artifact tests require explicit opt-in.
No app lifespan, SQL connection, patient fixture, or database mutation.
"""
import hashlib
import json
import os
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from src.auth import get_current_user
from src.research_ml import artifacts, service
from src.research_ml.artifacts import ResearchUnavailable
from src.research_ml.schemas import HeartRequest, DiabetesRequest, PredictionResponse, StatusResponse
from src.research_ml.trust import FEATURES, FILES
from src.research_ml.validation import validate_schema
from src.routers import research_ml_router

HEART = dict(age=63, sex=1, cp=1, trestbps=145, chol=233, fbs=1,
             restecg=2, thalach=150, exang=0, oldpeak=2.3, slope=3, ca=0, thal=6)
DIABETES = dict(glucose=148, diastolic_blood_pressure_mmhg=72, blood_pressure_type='diastolic',
                skin_thickness=35, insulin=None, bmi=33.6, diabetes_pedigree_function=0.627, age=50)


@pytest.fixture(autouse=True)
def forbid_database_connections(monkeypatch):
    import psycopg
    import sqlite3
    from sqlalchemy.engine import Engine
    def forbidden(*a, **kw):
        raise AssertionError('Research tests must never connect to a database')
    monkeypatch.setattr(Engine, 'connect', forbidden)
    monkeypatch.setattr(psycopg, 'connect', forbidden)
    monkeypatch.setattr(sqlite3, 'connect', forbidden)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', raising=False)
    monkeypatch.delenv('HMS_RESEARCH_ML_ARTIFACT_ROOT', raising=False)
    app = FastAPI()
    app.include_router(research_ml_router.router)
    with TestClient(app) as c:
        yield c


def authorize(client, role):
    client.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(role=role, user_id=1)


@pytest.mark.parametrize('route', ['status', 'heart', 'diabetes'])
def test_unauthenticated_rejected(client, route):
    r = client.get('/ml/research/status') if route == 'status' else client.post('/ml/research/'+route, json=HEART if route == 'heart' else DIABETES)
    assert r.status_code == 401


@pytest.mark.parametrize('role', ['patient', 'user', 'nurse', 'pharmacist', 'department_admin', 'research', 'Doctor'])
@pytest.mark.parametrize('route', ['status', 'heart', 'diabetes'])
def test_unauthorized_rejected(client, role, route):
    authorize(client, role)
    r = client.get('/ml/research/status') if route == 'status' else client.post('/ml/research/'+route, json=HEART if route == 'heart' else DIABETES)
    assert r.status_code == 403


@pytest.mark.parametrize('role', sorted(research_ml_router.APPROVED_ROLES))
def test_approved_roles_and_default_disabled(client, role):
    authorize(client, role)
    r = client.get('/ml/research/status')
    assert r.status_code == 200
    StatusResponse.model_validate(r.json())
    assert r.json()['backend_implemented'] is True
    assert r.json()['research_inference_enabled'] is False
    assert r.json()['inference_available'] is False
    assert r.headers['cache-control'] == 'private, no-store'
    for slug, payload in [('heart', HEART), ('diabetes', DIABETES)]:
        r = client.post('/ml/research/'+slug, json=payload)
        assert r.status_code == 503
        assert r.json()['detail']['code'] == 'RESEARCH_INFERENCE_DISABLED'
        assert 'probability' not in r.json()


@pytest.mark.parametrize('schema,base,field,value', [
    (HeartRequest, HEART, 'cp', 0), (HeartRequest, HEART, 'cp', 5),
    (HeartRequest, HEART, 'slope', 0), (HeartRequest, HEART, 'thal', 2),
    (HeartRequest, HEART, 'ca', 1.5), (HeartRequest, HEART, 'ca', -1),
    (HeartRequest, HEART, 'sex', True), (HeartRequest, HEART, 'age', False),
    (HeartRequest, HEART, 'age', '63'), (HeartRequest, HEART, 'age', None),
    (HeartRequest, HEART, 'age', 17), (HeartRequest, HEART, 'age', 111),
    (HeartRequest, HEART, 'chol', 0), (HeartRequest, HEART, 'oldpeak', -1),
    (HeartRequest, HEART, 'thalach', 241), (HeartRequest, HEART, 'trestbps', 59),
    (DiabetesRequest, DIABETES, 'age', 20), (DiabetesRequest, DIABETES, 'age', 111),
    (DiabetesRequest, DIABETES, 'insulin', 0), (DiabetesRequest, DIABETES, 'insulin', -1),
    (DiabetesRequest, DIABETES, 'skin_thickness', 0), (DiabetesRequest, DIABETES, 'bmi', 0),
    (DiabetesRequest, DIABETES, 'glucose', 0), (DiabetesRequest, DIABETES, 'glucose', 601),
    (DiabetesRequest, DIABETES, 'blood_pressure_type', 'systolic'),
    (DiabetesRequest, DIABETES, 'diastolic_blood_pressure_mmhg', '120/80'),
    (DiabetesRequest, DIABETES, 'diastolic_blood_pressure_mmhg', True),
    (DiabetesRequest, DIABETES, 'diabetes_pedigree_function', -0.1),
])
def test_invalid_inputs(schema, base, field, value):
    with pytest.raises(ValidationError):
        schema.model_validate({**base, field: value})


@pytest.mark.parametrize('schema,base', [(HeartRequest, HEART), (DiabetesRequest, DIABETES)])
def test_missing_extra_and_nonfinite(schema, base):
    required = set(schema.model_fields) - {n for n, f in schema.model_fields.items() if not f.is_required()}
    for field in required:
        with pytest.raises(ValidationError):
            schema.model_validate({k: v for k, v in base.items() if k != field})
    for extra in ('patient_id', 'blood_pressure', 'systolic_blood_pressure_mmhg', 'ethnicity', 'population_eligible'):
        with pytest.raises(ValidationError):
            schema.model_validate({**base, extra: 1})
    for field, value in base.items():
        if type(value) in (int, float):
            for bad in (float('nan'), float('inf'), -float('inf'), True, [], {}):
                with pytest.raises(ValidationError):
                    schema.model_validate({**base, field: bad})


def test_diastolic_mapping_and_optional_imputation():
    mapped = DiabetesRequest.model_validate(DIABETES).features()
    assert mapped['blood_pressure'] == 72
    assert set(mapped) == set(FEATURES['diabetes'])
    for schema, base, names in [(HeartRequest, HEART, ['ca', 'thal']), (DiabetesRequest, DIABETES, ['insulin', 'skin_thickness'])]:
        for payload in ({k: v for k, v in base.items() if k not in names}, {**base, **dict.fromkeys(names)}):
            result = schema.model_validate(payload).features()
            assert all(result[n] is None for n in names)


def test_http_validation_and_size(client):
    authorize(client, 'doctor')
    assert client.post('/ml/research/heart', json={**HEART, 'cp': 0}).status_code == 422
    assert client.post('/ml/research/heart', content=b' ' * 4097).status_code == 413
    assert client.post('/ml/research/heart', content=iter([b' ' * 2048, b' ' * 2049])).status_code == 413


def test_api_contract_with_mock_worker(client, monkeypatch):
    authorize(client, 'doctor')
    monkeypatch.setenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', 'true')
    monkeypatch.setenv('HMS_RESEARCH_ML_ARTIFACT_ROOT', '/mock')
    docs = fake_docs('heart')
    monkeypatch.setattr(service, 'verify_model', lambda *a: (docs, b''))
    monkeypatch.setattr(service, 'validate_schema', lambda *a: None)
    monkeypatch.setattr(service, 'invoke_worker', lambda *a: {'probability': 0.5})
    r = client.post('/ml/research/heart', json=HEART)
    assert r.status_code == 200
    result = PredictionResponse.model_validate(r.json())
    assert result.predicted_class == 1
    assert result.research_only and not result.clinically_validated and result.requires_doctor_review
    assert set(r.json()) == set(PredictionResponse.model_fields)


def fake_docs(slug):
    return {'metadata': {'version': '1.0.0', 'pipeline_sha256': FILES[f'{slug}/{slug}_pipeline.joblib'][1]},
            'evaluation': {'held_out_test_metrics': {'threshold': 0.5}, 'limitations': []},
            'feature_schema': {'target': {'definition': 'Research class'}}}


@pytest.mark.parametrize('code', sorted(service.PUBLIC_CODES - {'RESEARCH_INFERENCE_DISABLED'}))
def test_api_failure_never_fabricates(client, monkeypatch, code):
    authorize(client, 'doctor')
    def unavailable(*_a):
        raise ResearchUnavailable(code)
    monkeypatch.setattr(service, 'predict', unavailable)
    r = client.post('/ml/research/heart', json=HEART)
    assert r.status_code == 503
    assert r.json()['detail']['code'] == code
    assert 'probability' not in r.json()
    assert '/home/' not in r.text


def test_bad_zip_checksum(tmp_path):
    archive = tmp_path / 'bad.zip'
    archive.write_bytes(b'bad archive')
    with pytest.raises(ResearchUnavailable, match='PACKAGE_INTEGRITY_FAILURE'):
        artifacts.extract_package(archive, tmp_path / 'extract')
    assert not (tmp_path / 'extract').exists()


def test_untrusted_paths(tmp_path):
    for path in ['relative', '/tmp', str(tmp_path)]:
        with pytest.raises(ResearchUnavailable):
            artifacts.protected_path(path, directory=True)


def test_model_unknown():
    with pytest.raises(ResearchUnavailable, match='MODEL_UNKNOWN'):
        artifacts.verify_model('/anything', 'unknown')


def test_artifact_checksum_and_missing_metadata(tmp_path, monkeypatch):
    monkeypatch.setattr(artifacts, 'protected_path', lambda p, **kw: Path(p))
    (tmp_path / 'heart').mkdir()
    with pytest.raises(ResearchUnavailable, match='ARTIFACT_UNAVAILABLE'):
        artifacts.verify_model(tmp_path, 'heart')
    (tmp_path / 'heart/heart_pipeline.joblib').write_bytes(b'corrupted')
    with pytest.raises(ResearchUnavailable, match='ARTIFACT_INTEGRITY_FAILURE'):
        artifacts.verified_bytes(tmp_path, 'heart/heart_pipeline.joblib')


def test_invalid_schema():
    for schema in ({}, {'features': []}, {'features': [{'name': n} for n in reversed(FEATURES['heart'])]}):
        with pytest.raises(ResearchUnavailable, match='ARTIFACT_INTEGRITY_FAILURE'):
            validate_schema('heart', schema)


@pytest.mark.parametrize('code,flag', [('ARTIFACT_UNAVAILABLE', 'true'), ('ARTIFACT_INTEGRITY_FAILURE', 'true'),
                                     ('DEPENDENCY_INCOMPATIBILITY', 'true'), ('WORKER_UNAVAILABLE', 'true'),
                                     ('WORKER_TIMEOUT', 'true'), ('RESEARCH_INFERENCE_DISABLED', 'false')])
def test_status_accuracy(monkeypatch, code, flag):
    monkeypatch.setenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', flag)
    monkeypatch.setenv('HMS_RESEARCH_ML_ARTIFACT_ROOT', '/mock')
    def unavailable(*a):
        raise ResearchUnavailable(code)
    monkeypatch.setattr(service, 'verify_model', unavailable if code.startswith('ARTIFACT') else lambda *a: (fake_docs('heart'), b''))
    monkeypatch.setattr(service, 'validate_schema', lambda *a: None)
    monkeypatch.setattr(service, 'invoke_worker', unavailable)
    state = service.status()
    StatusResponse.model_validate(state)
    assert not state['inference_available']
    assert state['models']['heart']['status'] == code


def test_invalid_flag(monkeypatch):
    monkeypatch.setenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', 'yes')
    assert service.status()['models']['heart']['status'] == 'CONFIGURATION_INVALID'


ACTUAL = pytest.mark.skipif(os.getenv('HMS_TEST_TRUSTED_RESEARCH_ML') != 'true', reason='Explicit trusted synthetic inference opt-in required')


@ACTUAL
@pytest.mark.parametrize('slug,payload,reference', [('heart', HEART, 0.1746287558789704), ('diabetes', DIABETES, 0.6978439610151341)])
def test_actual_trusted_inference(monkeypatch, slug, payload, reference):
    monkeypatch.setenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', 'true')
    schema = HeartRequest if slug == 'heart' else DiabetesRequest
    features = schema.model_validate(payload).features()
    result = service.predict(slug, features)
    assert result == service.predict(slug, features)
    PredictionResponse.model_validate(result)
    assert result['probability'] == pytest.approx(reference, abs=1e-12)
    assert 0 <= result['probability'] <= 1
    assert result['predicted_class'] == int(result['probability'] >= result['threshold_used'])
    optional = service.OPTIONAL[slug]
    imputed = service.predict(slug, {**features, **dict.fromkeys(optional)})
    assert imputed['imputed_optional_features'] == optional
    assert 0 <= imputed['probability'] <= 1
    docs, _ = artifacts.verify_model(service.artifact_root(), slug)
    assert [f['name'] for f in docs['feature_schema']['features']] == FEATURES[slug]


@ACTUAL
def test_actual_ready_disabled_admin_and_api(monkeypatch, client):
    # client fixture clears configuration deliberately: restore operator-selected test paths.
    monkeypatch.setenv('HMS_RESEARCH_ML_ARTIFACT_ROOT', os.environ['HMS_TEST_ARTIFACT_ROOT'])
    monkeypatch.setenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', 'true')
    assert all(m['enabled'] for m in service.status()['models'].values())
    authorize(client, 'hospital_admin')
    for slug, payload in [('heart', HEART), ('diabetes', DIABETES)]:
        r = client.post('/ml/research/'+slug, json=payload)
        assert r.status_code == 200
        PredictionResponse.model_validate(r.json())
    monkeypatch.setenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', 'false')
    state = service.status()
    assert not state['inference_available']
    assert all(m['artifact_verified'] and m['status'] == 'RESEARCH_INFERENCE_DISABLED' for m in state['models'].values())
    models = service.admin_models()['models']
    assert models[0]['recall'] == 50.0 and models[1]['auc_roc'] == 96.8
    assert models[0]['evaluation_metrics']['test_sample_count'] == 154
    assert models[1]['evaluation_metrics']['test_sample_count'] == 61
    assert all(m['accuracy'] is None for m in models[2:])


@ACTUAL
def test_worker_protocol_timeout_failure_and_busy(monkeypatch):
    import subprocess
    import fcntl
    root = service.artifact_root()
    monkeypatch.setenv('HMS_ENABLE_RESEARCH_ML_INFERENCE', 'true')
    def timeout(*a, **kw):
        raise subprocess.TimeoutExpired('worker', 20)
    with patch.object(service.subprocess, 'run', timeout):
        with pytest.raises(ResearchUnavailable, match='WORKER_TIMEOUT'):
            service.invoke_worker(root, 'heart', HEART)
    for raw in [b'{}', b'[]', b'{"probability":true}', b'{"probability":NaN}', b'{"probability":1.1}',
                b'{"probability":0.5,"path":"secret"}', b'x' * 5000, b'{"error":"/secret"}']:
        def malformed(*a, **kw):
            kw['stdout'].write(raw)
            return SimpleNamespace(returncode=0)
        with patch.object(service.subprocess, 'run', malformed):
            with pytest.raises(ResearchUnavailable):
                service.invoke_worker(root, 'heart', HEART)
    def malformed_status(*a, **kw):
        kw['stdout'].write(b'{"ready":1}')
        return SimpleNamespace(returncode=0)
    with patch.object(service.subprocess, 'run', malformed_status):
        with pytest.raises(ResearchUnavailable, match='WORKER_PROTOCOL_INVALID'):
            service.invoke_worker(root, 'heart')
    with open(Path(root)/'.worker.lock', 'rb') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with pytest.raises(ResearchUnavailable, match='WORKER_BUSY'):
            service.invoke_worker(root, 'heart', HEART)
    def crashed(*a, **kw):
        return SimpleNamespace(returncode=1)
    with patch.object(service.subprocess, 'run', crashed):
        with pytest.raises(ResearchUnavailable, match='WORKER_UNAVAILABLE'):
            service.invoke_worker(root, 'heart', HEART)
    monkeypatch.setenv('HMS_RESEARCH_ML_PYTHON', '/nonexistent/bin/python')
    with pytest.raises(ResearchUnavailable, match='WORKER_UNAVAILABLE'):
        service.invoke_worker(root, 'heart', HEART)


def test_no_clinical_or_database_dependencies():
    import ast
    root = Path(service.__file__).parent
    for path in root.glob('*.py'):
        tree = ast.parse(path.read_text())
        imports = [n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)]
        assert not any(n and any(s in n for s in ('database', 'routers', 'models', 'chat', 'report_service')) for n in imports)


@pytest.mark.parametrize('case', ['traversal', 'symlink', 'duplicate', 'executable', 'unexpected'])
def test_archive_structure_rejection(tmp_path, monkeypatch, case):
    import stat
    import zipfile
    archive = tmp_path / 'structural.zip'
    # Re-anchor only this synthetic archive to exercise defenses behind outer checksum.
    with zipfile.ZipFile(archive, 'w') as z:
        for name in [*FILES, 'TRANSFER_MANIFEST.json']:
            i = zipfile.ZipInfo(name)
            i.external_attr = (stat.S_IFREG | 0o600) << 16
            if name == next(iter(FILES)):
                if case == 'traversal': i.filename = '../escape'
                if case == 'symlink': i.external_attr = (stat.S_IFLNK | 0o777) << 16
                if case == 'executable': i.external_attr = (stat.S_IFREG | 0o700) << 16
            z.writestr(i, b'{}')
        if case == 'duplicate':
            with pytest.warns(UserWarning):
                z.writestr(next(iter(FILES)), b'duplicate')
        if case == 'unexpected': z.writestr('run.py', b'pass')
    raw = archive.read_bytes()
    monkeypatch.setattr(artifacts, 'PACKAGE_SIZE', len(raw))
    monkeypatch.setattr(artifacts, 'PACKAGE_SHA256', hashlib.sha256(raw).hexdigest())
    with pytest.raises(ResearchUnavailable, match='PACKAGE_INTEGRITY_FAILURE'):
        artifacts.extract_package(archive, tmp_path / 'out')
    assert not (tmp_path / 'out').exists()


@ACTUAL
def test_actual_worker_dependency_and_class_guards():
    import subprocess
    interpreter = os.environ['HMS_RESEARCH_ML_PYTHON']
    code = '''
import sys,io
sys.path.insert(0, sys.argv[1])
from src.research_ml import worker
from src.research_ml.artifacts import verify_model,ResearchUnavailable
from unittest.mock import patch
with patch('importlib.metadata.version',return_value='0.0.0'):
    try: worker.check_dependencies()
    except ResearchUnavailable as e: assert e.code=='DEPENDENCY_INCOMPATIBILITY'
    else: raise AssertionError('accepted incompatible dependencies')
import joblib
for slug in ('heart','diabetes'):
    docs,data=verify_model(sys.argv[2],slug)
    model=joblib.load(io.BytesIO(data))
    worker.validate_model(model,slug)
    if slug=='heart': model.named_steps['clf'].classes_=model.classes_[::-1]
    else: model.classes_=model.classes_[::-1]
    try: worker.validate_model(model,slug)
    except ResearchUnavailable as e: assert e.code=='MODEL_STRUCTURE_INVALID'
    else: raise AssertionError('accepted reversed classes')
print('dependency and class guards pass')
'''
    result = subprocess.run([interpreter, '-I', '-', str(Path(service.__file__).parents[2]), service.artifact_root()],
                            input=code, text=True, capture_output=True, timeout=20,
                            env={'PATH': '/usr/bin:/bin', 'OPENBLAS_NUM_THREADS': '1', 'OMP_NUM_THREADS': '1'})
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == 'dependency and class guards pass'


@ACTUAL
def test_real_timeout_reaps_child_and_releases_lock(monkeypatch):
    import subprocess
    children = []
    original = subprocess.Popen
    class TrackedProcess(original):
        def __init__(self, *a, **kw):
            super().__init__(*a, **kw)
            children.append(self)
    with patch.object(service.subprocess, 'Popen', TrackedProcess), patch.object(service, 'TIMEOUT_SECONDS', 0.001):
        with pytest.raises(ResearchUnavailable, match='WORKER_TIMEOUT'):
            service.invoke_worker(service.artifact_root(), 'heart', HEART)
    assert children and all(child.poll() is not None for child in children)
    assert 0 <= service.invoke_worker(service.artifact_root(), 'heart', HEART)['probability'] <= 1
