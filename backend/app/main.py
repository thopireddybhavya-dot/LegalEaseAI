"""FastAPI application entrypoint for LegalEase AI backend."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import admin, auth, documents, intelligence
from app.config.settings import get_settings
from app.database.session import init_db
from app.middleware.logging_middleware import RequestContextMiddleware

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.resolved_upload_dir
    settings.resolved_vector_dir
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "Production-ready REST API backend for **LegalEase AI**: OCR parsing, "
        "clause classification, plain-language simplification, risk analysis, "
        "grounded FAISS RAG Q&A with page citations, contract comparison, "
        "multilingual translation, downloadable PDF reports, and admin analytics."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(RequestContextMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

prefix = settings.api_v1_prefix
app.include_router(auth.router, prefix=prefix)
app.include_router(documents.router, prefix=prefix)
app.include_router(intelligence.router, prefix=prefix)
app.include_router(admin.router, prefix=prefix)


@app.get("/health", tags=["System"])
def health_check():
    return {"status": "ok", "service": settings.app_name, "environment": settings.app_env}
