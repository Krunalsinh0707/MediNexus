"""Strict public contract; no patient identifiers or population claims accepted."""
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
from .validation import validate_features

Number = Annotated[float, Field(strict=True, allow_inf_nan=False)]
Category = Annotated[int, Field(strict=True)]


class StrictSchema(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, allow_inf_nan=False)


class HeartRequest(StrictSchema):
    age: Number
    sex: Category
    cp: Category
    trestbps: Number
    chol: Number
    fbs: Category
    restecg: Category
    thalach: Number
    exang: Category
    oldpeak: Number
    slope: Category
    ca: Category | None = None
    thal: Category | None = None

    @model_validator(mode='after')
    def validate_ranges(self):
        validate_features('heart', self.model_dump())
        return self

    def features(self):
        return self.model_dump()


class DiabetesRequest(StrictSchema):
    glucose: Number
    diastolic_blood_pressure_mmhg: Number
    blood_pressure_type: Literal['diastolic']
    skin_thickness: Number | None = None
    insulin: Number | None = None
    bmi: Number
    diabetes_pedigree_function: Number
    age: Number

    @model_validator(mode='after')
    def validate_ranges(self):
        validate_features('diabetes', self.features())
        return self

    def features(self):
        data = self.model_dump(exclude={'blood_pressure_type', 'diastolic_blood_pressure_mmhg'})
        data['blood_pressure'] = self.diastolic_blood_pressure_mmhg
        return data


class PredictionResponse(StrictSchema):
    model_slug: Literal['heart', 'diabetes']
    model_version: Literal['1.0.0']
    probability: Annotated[Number, Field(ge=0, le=1)]
    predicted_class: Literal[0, 1]
    threshold_used: Literal[0.5]
    imputed_optional_features: list[str]
    artifact_sha256: Annotated[str, Field(pattern=r'^[a-f0-9]{64}$')]
    research_only: Literal[True]
    clinically_validated: Literal[False]
    requires_doctor_review: Literal[True]
    target_definition: str
    limitations: list[str]
    disclaimer: str

    @model_validator(mode='after')
    def coherent_prediction(self):
        if self.predicted_class != int(self.probability >= self.threshold_used):
            raise ValueError('Inconsistent prediction')
        return self


class ModelStatus(StrictSchema):
    enabled: bool
    status: Literal['READY', 'ARTIFACT_UNAVAILABLE', 'ARTIFACT_INTEGRITY_FAILURE',
                    'ARTIFACT_UNTRUSTED', 'DEPENDENCY_INCOMPATIBILITY', 'WORKER_UNAVAILABLE',
                    'WORKER_TIMEOUT', 'WORKER_PROTOCOL_INVALID', 'WORKER_BUSY',
                    'MODEL_STRUCTURE_INVALID', 'RESEARCH_INFERENCE_DISABLED', 'CONFIGURATION_INVALID']
    reason: str
    artifact_verified: bool


class StatusModels(StrictSchema):
    heart: ModelStatus
    diabetes: ModelStatus


class StatusResponse(StrictSchema):
    backend_implemented: Literal[True]
    research_inference_enabled: bool
    research_only: Literal[True]
    clinically_validated: Literal[False]
    inference_available: bool
    reason: str
    models: StatusModels
