from fastapi import FastAPI, Request as HTTPRequest
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError
from .planner import Plan, Request, schedule
from .pdf import PDF_BODY, preview, progress
from .auth import router as auth_router, require_account
from fastapi import Depends
from .routes import router
from .diagnostics import router as diagnostics_router
from .ai_routes import router as ai_router
from .lectures import router as lecture_router
from .recordings import router as recording_router
from .revision import router as revision_router
from .calendar_export import router as calendar_router
from .course_analysis import router as analysis_router

app = FastAPI(title="Academic Recovery", version="0.1.0")


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/plan")
def plan(request: Request) -> Plan:
    return schedule(request)


app.post(
    "/api/pages",
    openapi_extra=PDF_BODY,
    response_model_exclude_defaults=True,
    dependencies=[Depends(require_account)],
)(preview)
app.get("/api/pdf-progress")(progress)
app.include_router(auth_router)
for protected in (
    router,
    diagnostics_router,
    ai_router,
    lecture_router,
    recording_router,
    revision_router,
    calendar_router,
    analysis_router,
):
    app.include_router(protected, dependencies=[Depends(require_account)])


@app.exception_handler(ValueError)
async def invalid(request: HTTPRequest, exc: ValueError) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.exception_handler(IntegrityError)
@app.exception_handler(StaleDataError)
async def conflict(request: HTTPRequest, exc: Exception) -> JSONResponse:
    return JSONResponse(
        {"detail": "Concurrent change. Reload and retry."}, status_code=409
    )


@app.exception_handler(RequestValidationError)
async def invalid_request(request: HTTPRequest, exc: RequestValidationError):
    if request.url.path.startswith("/api/auth/"):
        return JSONResponse(
            {"detail": "Invalid authentication request"}, status_code=422
        )
    # Raw inputs can contain entire transcripts, secrets or non-UTF8 upload bytes.
    errors = [
        {key: error[key] for key in ("type", "loc", "msg")} for error in exc.errors()
    ]
    return JSONResponse({"detail": errors}, status_code=422)
