"""Admin RBAC analytics APIs: users, documents, statistics, and audit activity."""

from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth.security import require_admin
from app.database.session import get_db
from app.models.entities import (
    AuditLog,
    ChatHistory,
    Clause,
    Document,
    Report,
    RiskAnalysis,
    User,
)
from app.schemas.api_schemas import (
    AdminStatisticsResponse,
    AuditLogItem,
    DocumentListItem,
    UserProfileResponse,
)

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/users", response_model=List[UserProfileResponse])
def admin_list_users(
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return db.query(User).order_by(User.created_at.desc()).limit(limit).all()


@router.get("/documents", response_model=List[DocumentListItem])
def admin_list_documents(
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return db.query(Document).order_by(Document.uploaded_at.desc()).limit(limit).all()


@router.get("/statistics", response_model=AdminStatisticsResponse)
def admin_statistics(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total_users = db.query(func.count(User.id)).scalar() or 0
    active_users = db.query(func.count(User.id)).filter(User.is_active.is_(True)).scalar() or 0
    total_documents = db.query(func.count(Document.id)).scalar() or 0
    scanned_documents = (
        db.query(func.count(Document.id)).filter(Document.is_scanned.is_(True)).scalar() or 0
    )
    total_clauses = db.query(func.count(Clause.id)).scalar() or 0
    total_chat_queries = db.query(func.count(ChatHistory.id)).scalar() or 0
    total_reports = db.query(func.count(Report.id)).scalar() or 0

    type_rows = db.query(Document.document_type, func.count(Document.id)).group_by(Document.document_type).all()
    docs_by_type = {str(dtype): int(cnt) for dtype, cnt in type_rows}

    risk_rows = (
        db.query(RiskAnalysis.risk_level, func.count(RiskAnalysis.id))
        .group_by(RiskAnalysis.risk_level)
        .all()
    )
    risk_dist = {r.value if hasattr(r, "value") else str(r): int(cnt) for r, cnt in risk_rows}

    return AdminStatisticsResponse(
        total_users=int(total_users),
        active_users=int(active_users),
        total_documents=int(total_documents),
        scanned_documents=int(scanned_documents),
        total_clauses=int(total_clauses),
        total_chat_queries=int(total_chat_queries),
        total_reports_generated=int(total_reports),
        documents_by_type=docs_by_type,
        risk_distribution=risk_dist,
    )


@router.get("/activity", response_model=List[AuditLogItem])
def admin_activity(
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
