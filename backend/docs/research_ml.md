# BE-ML-001/002 research inference handoff — 2026-12-11

Research only. No external clinical validation. Inference remains disabled by default.

## Trust and architecture

The owner-approved 24,698-byte transfer has SHA-256
`898c70afed1d9fb62a274adc6730a780e47040e413a51e68ebf8117ab5c33f3f`.
`src/research_ml/trust.py` pins the complete 13-file manifest (plus the transfer manifest). Provisioning rejects an incorrect outer hash, CRC failure, missing/extra/duplicate entries, traversal, symlinks, executable modes, manifest disagreement, and per-file/checksum-list disagreement before extraction or deserialization. No serialized artifacts or datasets are tracked. Raw diabetes dataset redistribution terms remain unverified.

The API process imports no ML libraries for inference. Each operation starts the explicitly configured isolated interpreter with `-I`, fixed repository worker code and a fixed artifact root. JSON requests accept model slug and features only. All model names/versions, classes `[0,1]`, model family, trained feature order, pinned schema, hashes and exact library versions are checked. Verified bytes are deserialized from memory, eliminating hash-to-load file replacement. Joblib can execute code: the owner-approved package hash and protected storage are mandatory trust boundaries, not a sandbox for arbitrary models.

A nonblocking POSIX file lock allows **one child per artifact root across API processes**; contention returns 503 `WORKER_BUSY`. The worker exits after each operation. Parent timeout is 20 seconds and kills/reaps the child. Worker CPU limit is 15 seconds, address-space limit 2 GiB, file output limit 16 KiB, parent wire response limit 4096 bytes. API/worker input limit is 4096 bytes; numerical threads are capped at one. Environment is reduced to fixed nonsecret runtime settings; stderr is discarded, feature values are never logged. No shell, user filenames, patient identifiers, database import, network call or clinical write exists in the inference path. This is a dependency/process boundary for trusted artifacts, not an OS security sandbox for malicious pickle.

Status probes verify actual loading and estimator structure but do not generate a prediction. No fabricated fallback exists. Errors expose safe codes, not paths or exception text. Linux/POSIX is required (`fcntl`, resource limits); Windows and container operation are not verified.

## Configuration and setup

Exactly three environment variables are implemented:

| Variable | Default | Meaning |
|---|---|---|
| `HMS_ENABLE_RESEARCH_ML_INFERENCE` | `false` | Only exact `true`/`false` accepted; invalid configuration fails closed |
| `HMS_RESEARCH_ML_ARTIFACT_ROOT` | unset | Absolute protected external package directory |
| `HMS_RESEARCH_ML_PYTHON` | unset | Absolute isolated venv Python with `pyvenv.cfg`; owner/root controlled, no group/other write permissions on runtime ancestors |

Artifact root/directories/files must be operator-owned, private (0700/0600), outside the repository, with no symlink components or group/other writable ancestors. Root-owned non-writable ancestors are allowed. Provision into a new destination only:

```bash
python backend/scripts/provision_research_ml.py APPROVED_ZIP PRIVATE_NEW_DESTINATION
python3.13 -m venv PRIVATE_ENV
PRIVATE_ENV/bin/python -m pip install -r backend/requirements-research-inference.txt
```

The five exact dependencies are numpy 2.1.3, pandas 2.3.3, scipy 1.16.3, scikit-learn 1.6.1, joblib 1.6.0. The authoritative transferred requirements match the tracked dedicated requirements. Training Python was 3.13.18; tested worker Python is 3.13.8 (same minor, actual inference verified). Other Python minors fail closed. Required installed transitive dependencies: cloudpickle 3.1.3, python-dateutil 4.0.0, pytz 2026.6, threadpoolctl 3.8.0, tzdata 2026.6. These are dependency requirements, not unrelated installations. Existing backend dependencies were not changed.

This workspace uses `/home/codespace/medinexus-research-ml/artifacts` and `/home/codespace/medinexus-research-ml/inference-env/bin/python`, backed by a private copy of Python at `python-3.13.8/` under that same private parent. The shared host Python was group-writable, so it was copied rather than weakening trust checks or changing host permissions. An initial `worker-env/` and incomplete `venv/` also remain outside Git, unused by the final configuration. No application environment file was enabled or edited. Only synthetic verification commands set the flag to true.

## Exact API contract

All three routes require authenticated `doctor`, `emergency_doctor`, `admin` or `hospital_admin`. Patients, ordinary staff, `department_admin`, and unprovisioned `research` role are denied. Authentication uses the existing database-backed current-user dependency in normal operation; HTTP tests override authentication explicitly. Existing `/admin/models` authorization remains unchanged, including its existing department administrator access to metadata.

`GET /ml/research/status` returns:

```json
{"backend_implemented":true,"research_inference_enabled":false,"research_only":true,"clinically_validated":false,"inference_available":false,"reason":"Research inference is gated; inspect per-model status.","models":{"heart":{"enabled":false,"status":"RESEARCH_INFERENCE_DISABLED","reason":"Research inference disabled","artifact_verified":true},"diabetes":{"enabled":false,"status":"RESEARCH_INFERENCE_DISABLED","reason":"Research inference disabled","artifact_verified":true}}}
```

Per-model statuses: `READY`, `RESEARCH_INFERENCE_DISABLED`, `ARTIFACT_UNAVAILABLE`, `ARTIFACT_INTEGRITY_FAILURE`, `ARTIFACT_UNTRUSTED`, `DEPENDENCY_INCOMPATIBILITY`, `WORKER_UNAVAILABLE`, `WORKER_TIMEOUT`, `WORKER_PROTOCOL_INVALID`, `WORKER_BUSY`, `MODEL_STRUCTURE_INVALID`, `CONFIGURATION_INVALID`. With missing artifact configuration, status is `ARTIFACT_UNAVAILABLE` even when the flag is off; the independent `research_inference_enabled` field still reports false. `inference_available` means at least one model is ready. Disabled probes verify pinned bytes/metadata without deserialization or starting a worker. Enabled probes start at most two sequential 20-second workers.

`POST /ml/research/heart` accepts only these top-level fields, in the exact trained order:

| Field | Constraint |
|---|---|
| age | finite number 18–110 |
| sex | integer 0 or 1 |
| cp | integer 1, 2, 3 or 4 |
| trestbps | finite number 60–260 mmHg |
| chol | finite number 80–700 mg/dL |
| fbs | integer 0 or 1 |
| restecg | integer 0, 1 or 2 |
| thalach | finite number 50–240 bpm |
| exang | integer 0 or 1 |
| oldpeak | finite number 0–10 |
| slope | integer 1, 2 or 3 |
| ca | optional null/omitted or integer 0, 1, 2, 3 |
| thal | optional null/omitted or integer 3, 6, 7 |

`POST /ml/research/diabetes` accepts:

| Field | Constraint |
|---|---|
| glucose | required finite number 20–600 mg/dL, 2h OGTT |
| diastolic_blood_pressure_mmhg | required finite number 20–180 mmHg |
| blood_pressure_type | required exact string `diastolic` |
| skin_thickness | optional null/omitted or finite number 1–120 mm |
| insulin | optional null/omitted or finite number 1–1200 uU/mL |
| bmi | required finite number 10–80 kg/m2 |
| diabetes_pedigree_function | required finite number 0–5 |
| age | required finite number 21–110 |

Booleans, numeric strings, nonfinite numbers, extra fields, ethnicity/eligibility claims, ambiguous/systolic BP fields, missing required values and zero optional measurements are rejected. Only the explicit diastolic API field maps internally to trained `blood_pressure`. Trained order: glucose, blood_pressure, skin_thickness, insulin, bmi, diabetes_pedigree_function, age. Optional nulls map to NaN solely for the verified pipeline's fitted imputation; required values are never invented. An attestation cannot detect a caller falsely labeling a systolic measurement; provenance remains a clinician responsibility.

Both prediction routes return exactly these fields (strict Pydantic schemas in `src/research_ml/schemas.py`):

```json
{"model_slug":"heart","model_version":"1.0.0","artifact_sha256":"04b37d4efc79c8c5a7727fbdb3f2b6e9e4af27642335271a35410d364982ac21","target_definition":"Cross-sectional angiographic presence of coronary disease (UCI num > 0 vs num == 0) at catheterization; NOT future onset prediction.","predicted_class":0,"probability":0.1746287558789704,"threshold_used":0.5,"imputed_optional_features":[],"research_only":true,"clinically_validated":false,"requires_doctor_review":true,"limitations":["Full verified dataset limitations are returned here."],"disclaimer":"RESEARCH PROTOTYPE ONLY. Not clinically validated for screening, diagnosis, reassurance, or treatment decisions. Requires doctor review."}
```

The example's probability is actual synthetic inference; its limitations array is abbreviated for documentation. `model_slug` is heart/diabetes, version is 1.0.0, SHA is pinned 64 lowercase hex, probability is finite [0,1], predicted class is 0/1 and must equal probability >= 0.5, threshold is 0.5, optional names list identifies null/omitted measurements. No confidence field exists. Diabetes target is deliberately described as the binary source dataset class without an established time horizon. All responses require true research/doctor-review flags and false clinical-validation flag.

Errors: unauthenticated 401, unauthorized 403, oversized body 413, schema validation 422, disabled/unavailable/timeout/busy inference 503 with `detail: {code, message, research_only:true}` and no prediction. Successful research responses are private/no-store. `/admin/models` retains the existing list/card keys, numeric percentages for accuracy/precision/recall/F1/AUC, and null unavailable metrics; adds verified metadata, raw evaluation metrics, limitations, sample count, artifact verification and inference state. CBC/hypertension explicitly remain `Deterministic Rules / Deferred` with null trained-model metrics.

## Evaluation, provenance and synthetic evidence

| Model | Accuracy | Precision | Recall | Specificity | F1 | ROC-AUC | PR-AUC | Brier | Held-out n |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Heart | .8852 | .8387 | .9286 | .8485 | .8814 | .9675 | .9654 | .0794 | 61 |
| Diabetes | .7143 | .6136 | .5000 | .8300 | .5510 | .7998 | .6648 | .1743 | 154 |

These are exact verified internal evaluation JSON values, not reproduced training or independent clinical evaluation. Both thresholds are .5. Heart uses UCI Cleveland/Detrano et al. (1988), 303 retrospective angiography referral records, canonical UCI categories and specialist tests; classifies existing angiographic CAD, never future heart attacks. Bundled provenance records UCI CC BY 4.0 attribution. Diabetes uses 768 NIDDK Pima source records via OpenML 37/mirror, female participants of Pima heritage aged >=21, substantial insulin/skin missingness and limited generalizability. Held-out recall is only 50%. Neither model has external clinical validation. No ethnicity is collected or inferred. Bundled secondary provenance asserts five-year onset but does not establish that horizon from original documentation, so API outputs do not repeat it. Diabetes dataset redistribution rights remain uncertain; no dataset was copied or downloaded.

Synthetic heart input: age=63, sex=1, cp=1, trestbps=145, chol=233, fbs=1, restecg=2, thalach=150, exang=0, oldpeak=2.3, slope=3, ca=0, thal=6. Observed probability **0.1746287558789704**, class **0**, no imputation. Pipeline SHA `04b37d4efc79c8c5a7727fbdb3f2b6e9e4af27642335271a35410d364982ac21`.

Synthetic diabetes input: glucose=148, diastolic_blood_pressure_mmhg=72, blood_pressure_type=diastolic, skin_thickness=35, insulin=null, bmi=33.6, diabetes_pedigree_function=.627, age=50. Observed probability **0.6978439610151341**, class **1**, imputed **insulin**. Pipeline SHA `bc9e1eb2d486d9033eff302b700f814f842798fc3e69efc022c30d6033b5ff4f`.

No numeric reference prediction examples were provided in the package. These observations establish new deterministic regression baselines; they are not claimed as comparison with independent package reference predictions. Tests also verify all optional features null, bounds, exact order and repeatability.

## Frontend and deployment requirements

Read-only inspected published frontend `1968263241c7c9015f91cccb467446fd78fb55b1`; its service, parser and form payload field names are compatible. Its allowed roles include department_admin/research: frontend owner must narrow to the four approved backend roles before activation. Both capability flags (`statusEndpointImplemented`, `backendInferenceImplemented`) default false there; enable only after coordinator review of integrated synthetic evidence and backend status. Keep routine patient inference, autosave and clinical chat integration off. No frontend/deployment branch was merged or edited.

The existing Dockerfile/compose have not been changed or verified for this architecture. A deployment owner must install a compatible private Python 3.13 isolated runtime with the dedicated requirements, mount protected verified artifacts outside the source tree, configure the two absolute paths and leave the flag false. The artifact root needs a private writable `.worker.lock` for cross-process exclusion; use one shared root on a local filesystem with working flock semantics per host, and private ownership matching the nonroot API UID. Read-only artifact files are supported but a wholly read-only root is not. Container memory must accommodate API plus a 2 GiB worker address-space ceiling. Do not bundle artifacts in Git or public image layers. Test actual container UID/permissions, timeout/kill, dependency metadata, health/readiness and concurrent requests before any controlled research activation. No production readiness, clinical suitability or deployment verification is claimed.
