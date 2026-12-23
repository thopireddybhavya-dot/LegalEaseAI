"""Document lifecycle, parsing, clause detection, simplification, risk, rights, deadlines, and summary APIs."""

from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.auth.security import get_current_user
from app.config.settings import get_settings
from app.database.session import get_db
from app.models.entities import (
    Clause,
    Deadline,
    Document,
    ProcessingStatus,
    RiskAnalysis,
    RiskLevel,
    User,
    UserRole,
)
from app.parser.document_parser import parse_document_file
from app.rag.pipeline import rag_pipeline
from app.schemas.api_schemas import (
    ClauseDetectionResponse,
    DeadlinesResponse,
    DocumentDetailResponse,
    DocumentListItem,
    DocumentUploadResponse,
    ResponsibilitiesResponse,
    RightsResponse,
    RiskAnalysisResponse,
    SimplifyResponse,
    SummaryResponse,
)
from app.services.legal_analyzer import (
    analyze_risks,
    classify_document,
    detect_clauses,
    extract_deadlines,
    generate_summary_and_obligations,
    simplify_clause,
)
from app.utils.audit import record_audit_log
from app.utils.file_security import safe_delete_file, validate_and_save_upload

router = APIRouter(prefix="/documents", tags=["Documents"])


def _get_accessible_document(doc_id: str, user: User, db: Session) -> Document:
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    if doc.owner_id != user.id and user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this document.")
    return doc


@router.post("/upload", response_model=DocumentUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(default=""),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    saved_path, orig_name, stored_name, file_type, size = await validate_and_save_upload(file)
    fallback_title = title.strip() or Path(orig_name).stem.replace("_", " ").replace("-", " ")

    doc = Document(
        owner_id=current_user.id,
        title=fallback_title[:255],
        original_filename=orig_name,
        stored_filename=stored_name,
        file_type=file_type,
        file_size_bytes=size,
        mime_type=(file.content_type or "application/octet-stream")[:120],
        processing_status=ProcessingStatus.PROCESSING,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    try:
        parsed = parse_document_file(saved_path, file_type, fallback_title)
        doc_type, conf = classify_document(parsed.full_text)
        summary_pack = generate_summary_and_obligations(parsed.full_text, doc_type)

        doc.title = (title.strip() or parsed.title)[:255]
        doc.document_type = doc_type
        doc.classification_confidence = conf
        doc.is_scanned = parsed.is_scanned
        doc.page_count = max(1, len(parsed.pages))
        doc.extracted_text = parsed.full_text
        doc.parsed_structure = parsed.to_structure_dict()
        doc.short_summary = str(summary_pack.get("short_summary", ""))
        doc.bullet_summary = list(summary_pack.get("bullet_summary", []))
        doc.executive_summary = str(summary_pack.get("executive_summary", ""))
        doc.key_points = list(summary_pack.get("key_points", []))
        doc.rights = list(summary_pack.get("rights", []))
        doc.responsibilities = list(summary_pack.get("responsibilities", []))

        # Populate deadlines immediately
        pages_dict = [{"page_number": p.page_number, "text": p.text} for p in parsed.pages]
        for dl in extract_deadlines(pages_dict):
            db.add(Deadline(document_id=doc.id, **dl))

        # Index RAG chunks/embeddings in FAISS (soft-fail if local model download is offline)
        try:
            rag_pipeline.index_document(db, doc, pages_dict)
        except Exception:
            pass

        doc.processing_status = ProcessingStatus.COMPLETED
        db.commit()
        db.refresh(doc)
    except Exception as exc:
        doc.processing_status = ProcessingStatus.FAILED
        doc.error_message = str(exc)[:500]
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Could not parse document: {exc}",
        ) from exc

    record_audit_log(
        db,
        "document.upload",
        "document",
        user_id=current_user.id,
        resource_id=doc.id,
        request=request,
        details={"filename": orig_name, "type": doc.document_type},
    )

    return DocumentUploadResponse(
        document_id=doc.id,
        document_type=doc.document_type,
        classification_confidence=doc.classification_confidence,
        upload_time=doc.uploaded_at,
        processing_status=doc.processing_status.value,
        is_scanned=doc.is_scanned,
        page_count=doc.page_count,
        filename=doc.original_filename,
    )


@router.get("", response_model=List[DocumentListItem])
def list_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Document)
        .filter(Document.owner_id == current_user.id)
        .order_by(Document.uploaded_at.desc())
        .all()
    )


@router.get("/{doc_id}", response_model=DocumentDetailResponse)
def get_document(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _get_accessible_document(doc_id, current_user, db)


@router.delete("/{doc_id}", status_code=status.HTTP_200_OK)
def delete_document(
    doc_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    settings = get_settings()
    safe_delete_file(settings.resolved_upload_dir, doc.stored_filename)
    safe_delete_file(settings.resolved_upload_dir, f"report_{doc.id}.pdf")
    rag_pipeline.delete_document_vectors(doc.id)

    db.delete(doc)
    db.commit()
    record_audit_log(db, "document.delete", "document", user_id=current_user.id, resource_id=doc_id, request=request)
    return {"message": "Document and associated vector embeddings deleted.", "document_id": doc_id}


@router.post("/{doc_id}/clauses", response_model=ClauseDetectionResponse)
def run_clause_detection(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    sections = (doc.parsed_structure or {}).get("sections", [])
    detected = detect_clauses(sections, doc.extracted_text)

    db.query(Clause).filter(Clause.document_id == doc.id).delete()
    saved: List[Clause] = []
    for item in detected:
        c = Clause(
            document_id=doc.id,
            clause_name=item["clause_name"],
            title=item["title"],
            original_text=item["original_text"],
            page_number=item["page_number"],
            confidence=item["confidence"],
        )
        db.add(c)
        saved.append(c)
    db.commit()
    for c in saved:
        db.refresh(c)

    return ClauseDetectionResponse(document_id=doc.id, total_clauses=len(saved), clauses=saved)


@router.post("/{doc_id}/simplify", response_model=SimplifyResponse)
def simplify_document_clauses(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    clauses = db.query(Clause).filter(Clause.document_id == doc.id).all()
    if not clauses:
        run_clause_detection(doc_id, current_user, db)
        clauses = db.query(Clause).filter(Clause.document_id == doc.id).all()

    items = []
    for c in clauses:
        simple = simplify_clause(c.clause_name, c.original_text)
        c.simple_explanation = simple["simple_explanation"]
        c.real_world_example = simple["real_world_example"]
        c.difficulty_level = simple["difficulty_level"]
        items.append(
            {
                "clause_id": c.id,
                "clause_name": c.clause_name,
                "original_clause": c.original_text,
                "simple_explanation": c.simple_explanation,
                "real_world_example": c.real_world_example,
                "difficulty_level": c.difficulty_level,
                "page_number": c.page_number,
            }
        )
    db.commit()
    return SimplifyResponse(document_id=doc.id, clauses=items)


@router.post("/{doc_id}/risk-analysis", response_model=RiskAnalysisResponse)
def run_risk_analysis(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    clauses = db.query(Clause).filter(Clause.document_id == doc.id).all()
    if not clauses:
        run_clause_detection(doc_id, current_user, db)
        clauses = db.query(Clause).filter(Clause.document_id == doc.id).all()

    payload = [
        {
            "id": c.id,
            "clause_name": c.clause_name,
            "original_text": c.original_text,
            "page_number": c.page_number,
        }
        for c in clauses
    ]
    analysis = analyze_risks(payload)

    # Sync per-clause risk fields
    by_id = {h["clause_id"]: h for h in analysis["highlighted_risky_clauses"] if h.get("clause_id")}
    for c in clauses:
        h = by_id.get(c.id)
        if h:
            c.risk_level = RiskLevel(h["risk_level"])
            c.risk_reason = h["reason"]
            c.recommendation = h["recommendation"]

    existing = db.query(RiskAnalysis).filter(RiskAnalysis.document_id == doc.id).first()
    if existing:
        existing.overall_risk_score = analysis["overall_risk_score"]
        existing.risk_level = RiskLevel(analysis["risk_level"])
        existing.high_risk_count = analysis["high_risk_count"]
        existing.medium_risk_count = analysis["medium_risk_count"]
        existing.low_risk_count = analysis["low_risk_count"]
        existing.reasons = analysis["reasons"]
        existing.recommendations = analysis["recommendations"]
        existing.highlighted_clauses = analysis["highlighted_risky_clauses"]
    else:
        db.add(
            RiskAnalysis(
                document_id=doc.id,
                overall_risk_score=analysis["overall_risk_score"],
                risk_level=RiskLevel(analysis["risk_level"]),
                high_risk_count=analysis["high_risk_count"],
                medium_risk_count=analysis["medium_risk_count"],
                low_risk_count=analysis["low_risk_count"],
                reasons=analysis["reasons"],
                recommendations=analysis["recommendations"],
                highlighted_clauses=analysis["highlighted_risky_clauses"],
            )
        )
    db.commit()

    return RiskAnalysisResponse(document_id=doc.id, **analysis)


@router.get("/{doc_id}/rights", response_model=RightsResponse)
def get_rights(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    return RightsResponse(document_id=doc.id, rights=doc.rights or [])


@router.get("/{doc_id}/responsibilities", response_model=ResponsibilitiesResponse)
def get_responsibilities(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    return ResponsibilitiesResponse(document_id=doc.id, responsibilities=doc.responsibilities or [])


@router.get("/{doc_id}/deadlines", response_model=DeadlinesResponse)
def get_deadlines(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    deadlines = (
        db.query(Deadline)
        .filter(Deadline.document_id == doc.id)
        .order_by(Deadline.page_number.asc())
        .all()
    )
    return DeadlinesResponse(document_id=doc.id, deadlines=deadlines)


@router.get("/{doc_id}/summary", response_model=SummaryResponse)
def get_summary(
    doc_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = _get_accessible_document(doc_id, current_user, db)
    return SummaryResponse(
        document_id=doc.id,
        short_summary=doc.short_summary,
        bullet_summary=doc.bullet_summary or [],
        executive_summary=doc.executive_summary,
        key_points=doc.key_points or [],
    )
