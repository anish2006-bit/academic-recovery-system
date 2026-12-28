from fastapi import FastAPI, Request as HTTPRequest
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError
from .planner import Plan, Request, schedule
from .pdf import extract_pages
from .routes import router
from .diagnostics import router as diagnostics_router
from .ai_routes import router as ai_router

app = FastAPI(title="Academic Recovery", version="0.1.0")


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/plan")
def plan(request: Request) -> Plan:
    return schedule(request)


app.post("/api/pages")(extract_pages)
app.include_router(router)
app.include_router(diagnostics_router)
app.include_router(ai_router)


@app.exception_handler(ValueError)
async def invalid(request: HTTPRequest, exc: ValueError) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.exception_handler(IntegrityError)
@app.exception_handler(StaleDataError)
async def conflict(request: HTTPRequest, exc: Exception) -> JSONResponse:
    return JSONResponse(
        {"detail": "Concurrent change. Reload and retry."}, status_code=409
    )
