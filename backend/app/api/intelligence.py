"""AI Chat (RAG), Search, Comparison, Glossary, Translation, and PDF Report endpoints."""

import html
import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.documents import _get_accessible_document, run_clause_detection
from app.auth.security import get_current_user
from app.database.session import get_db
from app.models.entities import ChatHistory, Clause, Deadline, Document, Report, RiskAnalysis, User
from app.rag.pipeline import rag_pipeline
from app.reports.pdf_generator import build_contract_report_pdf
from app.schemas.api_schemas import (
    ChatRequest,
    ChatResponse,
    CompareRequest,
    CompareResponse,
    GlossaryResponse,
    SearchMatch,
    SearchResponse,
    TranslateRequest,
    TranslateResponse,
)
from app.services.legal_analyzer import compare_clause_sets, lookup_glossary_term, translate_explanation
from app.utils.audit import record_audit_log

router = APIRouter(tags=["Intelligence & Reports"])


@router.post("/chat", response_model=ChatResponse)
def rag_chat(
    payload: ChatRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(payload.document_id, current_user, db)
    result = rag_pipeline.answer_question(doc.id, payload.question)

    history = ChatHistory(
        document_id=doc.id,
        user_id=current_user.id,
        question=payload.question,
        answer=result["answer"],
        confidence=result["confidence"],
        grounded=result["grounded"],
        sources=result["sources"],
    )
    db.add(history)
    db.commit()
    record_audit_log(db, "rag.chat", "document", user_id=current_user.id, resource_id=doc.id, request=request)
    return ChatResponse(**result)


@router.get("/search", response_model=SearchResponse)
def search_documents(
    q: str = Query(..., min_length=2, max_length=200),
    document_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query_str = q.strip()
    escaped_q = re.escape(query_str)
    highlight_re = re.compile(f"({escaped_q})", re.IGNORECASE)

    if document_id:
        docs = [_get_accessible_document(document_id, current_user, db)]
    else:
        docs = db.query(Document).filter(Document.owner_id == current_user.id).all()

    matches: list[SearchMatch] = []
    for doc in docs:
        clauses = db.query(Clause).filter(Clause.document_id == doc.id).all()
        for c in clauses:
            if query_str.lower() in c.original_text.lower() or query_str.lower() in c.clause_name.lower():
                idx = c.original_text.lower().find(query_str.lower())
                start = max(0, idx - 80) if idx >= 0 else 0
                end = min(len(c.original_text), start + 240)
                snippet = c.original_text[start:end].strip()
                safe_snippet = html.escape(snippet)
                highlighted = highlight_re.sub(r"<mark>\1</mark>", safe_snippet)
                matches.append(
                    SearchMatch(
                        document_id=doc.id,
                        page=c.page_number,
                        clause=c.clause_name,
                        snippet=snippet,
                        highlighted_snippet=highlighted,
                    )
                )

    return SearchResponse(query=query_str, total_matches=len(matches), matches=matches[:50])


@router.post("/compare", response_model=CompareResponse)
def compare_documents(
    payload: CompareRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.document_a_id == payload.document_b_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide two distinct document IDs.",
        )

    doc_a = _get_accessible_document(payload.document_a_id, current_user, db)
    doc_b = _get_accessible_document(payload.document_b_id, current_user, db)

    clauses_a = db.query(Clause).filter(Clause.document_id == doc_a.id).all()
    if not clauses_a:
        run_clause_detection(doc_a.id, current_user, db)
        clauses_a = db.query(Clause).filter(Clause.document_id == doc_a.id).all()

    clauses_b = db.query(Clause).filter(Clause.document_id == doc_b.id).all()
    if not clauses_b:
        run_clause_detection(doc_b.id, current_user, db)
        clauses_b = db.query(Clause).filter(Clause.document_id == doc_b.id).all()

    diff = compare_clause_sets(
        [
            {"clause_name": c.clause_name, "original_text": c.original_text, "page_number": c.page_number}
            for c in clauses_a
        ],
        [
            {"clause_name": c.clause_name, "original_text": c.original_text, "page_number": c.page_number}
            for c in clauses_b
        ],
    )
    record_audit_log(
        db,
        "document.compare",
        "document",
        user_id=current_user.id,
        resource_id=f"{doc_a.id}:{doc_b.id}",
        request=request,
    )
    return CompareResponse(document_a_id=doc_a.id, document_b_id=doc_b.id, **diff)


@router.get("/glossary/{term}", response_model=GlossaryResponse)
def get_glossary_term(term: str, current_user: User = Depends(get_current_user)):
    cleaned = term.strip()
    if len(cleaned) < 2 or len(cleaned) > 100:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid glossary term.")
    return GlossaryResponse(**lookup_glossary_term(cleaned))


@router.post("/translate", response_model=TranslateResponse)
def translate_text(payload: TranslateRequest, current_user: User = Depends(get_current_user)):
    return TranslateResponse(**translate_explanation(payload.text, payload.target_language))


@router.get("/reports/{document_id}")
def download_pdf_report(
    document_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(document_id, current_user, db)
    clauses = db.query(Clause).filter(Clause.document_id == doc.id).order_by(Clause.page_number.asc()).all()
    risk = db.query(RiskAnalysis).filter(RiskAnalysis.document_id == doc.id).first()
    deadlines = db.query(Deadline).filter(Deadline.document_id == doc.id).order_by(Deadline.page_number.asc()).all()

    pdf_path, filename = build_contract_report_pdf(doc, clauses, risk, deadlines)
    db.add(
        Report(
            document_id=doc.id,
            generated_by=current_user.id,
            report_filename=filename,
            file_size_bytes=pdf_path.stat().st_size,
        )
    )
    db.commit()
    record_audit_log(db, "report.generate", "report", user_id=current_user.id, resource_id=doc.id, request=request)

    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=f"{doc.title.replace(' ', '_')}_Report.pdf",
    )
