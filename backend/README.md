# LegalEase AI — Python FastAPI Backend

Modular REST API backend for **LegalEase AI** built with Python 3.13, FastAPI, SQLAlchemy 2.0, Alembic, JWT + bcrypt authentication, EasyOCR, PyMuPDF, pdfplumber, LangChain, Sentence Transformers, FAISS, ReportLab, and OpenAI-compatible LLM integration.

## Folder Structure

```
backend/
├── app/
│   ├── api/            # REST routers (auth, documents, intelligence, admin)
│   ├── auth/           # JWT tokens, bcrypt hashing, RBAC, token revocation
│   ├── config/         # Pydantic settings from environment variables
│   ├── database/       # SQLAlchemy engine, session factory, Base
│   ├── middleware/     # Request ID, latency & security headers
│   ├── models/         # 10 ORM models (Users, Documents, Chunks, Embeddings, Clauses, RiskAnalysis, Deadlines, ChatHistory, Reports, AuditLogs)
│   ├── ocr/            # EasyOCR + PyMuPDF scanned-page detection
│   ├── parser/         # Multi-format PDF/DOCX/TXT/Image parser
│   ├── rag/            # LangChain splitter + Sentence Transformers + FAISS pipeline
│   ├── reports/        # ReportLab downloadable PDF generator
│   ├── schemas/        # Pydantic v2 request/response schemas
│   ├── services/       # LLM client + legal analysis services
│   ├── utils/          # Upload security, path confinement, audit logger
│   └── main.py         # FastAPI app, Swagger UI, ReDoc, CORS
├── alembic/            # Database migrations
├── tests/              # pytest integration tests
├── uploads/            # Confined UUID-named uploads & generated PDFs
├── vector_store/       # Persisted per-document FAISS indexes
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
└── .env.example
```

## Quick Start (Local)

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Interactive API documentation:
- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc:** `http://localhost:8000/redoc`

## Quick Start (Docker with PostgreSQL & Redis)

```bash
cd backend
cp .env.example .env
# Edit .env to set strong JWT_SECRET_KEY, POSTGRES_PASSWORD, and OPENAI_API_KEY
docker compose up --build
```

## Database Migrations (Alembic)

```bash
alembic revision --autogenerate -m "initial schema"
alembic upgrade head
```

## Testing

```bash
pytest -v
```
