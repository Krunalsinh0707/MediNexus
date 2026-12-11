"""Staff-only research APIs. No persistence or legacy screening integration."""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.routing import APIRoute
from src.auth import get_current_user
from src.research_ml import service
from src.research_ml.artifacts import ResearchUnavailable
from src.research_ml.schemas import HeartRequest, DiabetesRequest, PredictionResponse, StatusResponse

APPROVED_ROLES = frozenset({'doctor', 'emergency_doctor', 'admin', 'hospital_admin'})


class BoundedResearchRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def bounded(request: Request):
            if request.method == 'POST':
                body = bytearray()
                async for chunk in request.stream():
                    if len(body) + len(chunk) > 4096:
                        raise HTTPException(413, detail='Research request exceeds 4096 bytes')
                    body.extend(chunk)
                request._body = bytes(body)
            response = await handler(request)
            response.headers['Cache-Control'] = 'private, no-store'
            response.headers['X-Content-Type-Options'] = 'nosniff'
            return response
        return bounded


router = APIRouter(prefix='/ml/research', tags=['Research ML'], route_class=BoundedResearchRoute)


async def research_actor(user=Depends(get_current_user)):
    if user.role not in APPROVED_ROLES:
        raise HTTPException(403, detail='Research inference requires an approved doctor or administrator role')
    return user


@router.get('/status', response_model=StatusResponse)
def research_status(actor=Depends(research_actor)):
    return service.status()


def infer(slug, data):
    try:
        return service.predict(slug, data.features())
    except ResearchUnavailable as exc:
        raise HTTPException(503, detail={'code': exc.code, 'message': 'Research inference is unavailable.',
                                        'research_only': True}) from None


@router.post('/heart', response_model=PredictionResponse)
def heart(data: HeartRequest, actor=Depends(research_actor)):
    return infer('heart', data)


@router.post('/diabetes', response_model=PredictionResponse)
def diabetes(data: DiabetesRequest, actor=Depends(research_actor)):
    return infer('diabetes', data)
