"""Integration tests for LegalEase AI FastAPI endpoints."""

import io
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

# Use an isolated SQLite database for tests
_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.name}"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-pytest-only-32-chars"

from app.main import app  # noqa: E402

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_auth_and_document_workflow():
    # Register
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Test Counsel",
            "email": "counsel@example.com",
            "password": "StrongPassword123!",
            "preferred_language": "en",
        },
    )
    assert reg.status_code == 201

    # Login
    login = client.post(
        "/api/auth/login",
        json={"email": "counsel@example.com", "password": "StrongPassword123!"},
    )
    assert login.status_code == 200
    tokens = login.json()
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    # Profile
    prof = client.get("/api/auth/profile", headers=headers)
    assert prof.status_code == 200
    assert prof.json()["email"] == "counsel@example.com"

    # Admin route denied for regular user
    admin_check = client.get("/api/admin/users", headers=headers)
    assert admin_check.status_code == 403

    # Upload TXT contract
    sample_contract = (
        "MASTER SERVICE AGREEMENT\n"
        "1. Payment Terms\nCustomer shall pay $10,000 due January 15, 2027.\n"
        "2. Renewal\nThis Agreement shall automatically renew annually unless 60 days notice is given.\n"
        "3. Termination\nEither party may terminate for material breach.\n"
        "4. Indemnification\nCustomer agrees to indemnify Provider with uncapped liability.\n"
    )
    upload = client.post(
        "/api/documents/upload",
        headers=headers,
        files={"file": ("service_agreement.txt", io.BytesIO(sample_contract.encode()), "text/plain")},
        data={"title": "Test Service Agreement"},
    )
    assert upload.status_code == 201
    doc_id = upload.json()["document_id"]
    assert upload.json()["document_type"] == "Service Agreement"

    # Clauses, simplification, risk, deadlines, summary, glossary
    clauses = client.post(f"/api/documents/{doc_id}/clauses", headers=headers)
    assert clauses.status_code == 200
    assert clauses.json()["total_clauses"] >= 1

    simplified = client.post(f"/api/documents/{doc_id}/simplify", headers=headers)
    assert simplified.status_code == 200

    risk = client.post(f"/api/documents/{doc_id}/risk-analysis", headers=headers)
    assert risk.status_code == 200
    assert 0 <= risk.json()["overall_risk_score"] <= 100

    deadlines = client.get(f"/api/documents/{doc_id}/deadlines", headers=headers)
    assert deadlines.status_code == 200

    summary = client.get(f"/api/documents/{doc_id}/summary", headers=headers)
    assert summary.status_code == 200

    glossary = client.get("/api/glossary/indemnification", headers=headers)
    assert glossary.status_code == 200

    search = client.get(f"/api/search?q=renew&document_id={doc_id}", headers=headers)
    assert search.status_code == 200
    assert search.json()["total_matches"] >= 1

    report = client.get(f"/api/reports/{doc_id}", headers=headers)
    assert report.status_code == 200
    assert report.headers["content-type"] == "application/pdf"

    # Delete
    deleted = client.delete(f"/api/documents/{doc_id}", headers=headers)
    assert deleted.status_code == 200


def test_public_no_login_access_and_admin_guard():
    # Admin endpoint remains strictly protected without credentials
    assert client.get("/api/admin/users").status_code == 401

    # Public glossary access works without authentication
    glossary = client.get("/api/glossary/indemnification")
    assert glossary.status_code == 200

    # Public document upload, listing, analysis, and deletion work without login
    sample = "NON-DISCLOSURE AGREEMENT\n1. Confidentiality\nParty shall keep all trade secrets confidential."
    upload = client.post(
        "/api/documents/upload",
        files={"file": ("public_nda.txt", io.BytesIO(sample.encode()), "text/plain")},
        data={"title": "Public NDA"},
    )
    assert upload.status_code == 201
    doc_id = upload.json()["document_id"]

    assert client.get("/api/documents").status_code == 200
    assert client.post(f"/api/documents/{doc_id}/clauses").status_code == 200
    assert client.delete(f"/api/documents/{doc_id}").status_code == 200
