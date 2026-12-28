from io import BytesIO
from fastapi import Body, FastAPI, HTTPException
from pydantic import BaseModel
from pypdf import PdfReader
from .planner import Plan, Request, schedule

app = FastAPI(title="Academic Recovery", version="0.1.0")


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/plan")
def plan(request: Request) -> Plan:
    return schedule(request)


class Page(BaseModel):
    page: int
    text: str


@app.post("/api/pages")
def extract_pages(pdf: bytes = Body(media_type="application/pdf")) -> list[Page]:
    if len(pdf) > 10_000_000:
        raise HTTPException(413, "Maximum PDF size is 10 MB")
    try:
        reader = PdfReader(BytesIO(pdf))
        if reader.is_encrypted or len(reader.pages) > 200:
            raise HTTPException(422, "Use an unencrypted PDF of up to 200 pages")
        return [Page(page=i, text=page.extract_text() or "")
                for i, page in enumerate(reader.pages, 1)]
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, "Could not read this PDF") from exc
