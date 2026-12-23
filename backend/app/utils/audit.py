"""Audit logging helper using parameterized SQLAlchemy inserts."""

from typing import Any, Dict, Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.models.entities import AuditLog


def record_audit_log(
    db: Session,
    action: str,
    resource_type: str,
    user_id: Optional[str] = None,
    resource_id: Optional[str] = None,
    request: Optional[Request] = None,
    details: Optional[Dict[str, Any]] = None,
) -> None:
    ip = None
    if request is not None and request.client is not None:
        ip = request.client.host
    entry = AuditLog(
        user_id=user_id,
        action=action[:120],
        resource_type=resource_type[:80],
        resource_id=resource_id[:80] if resource_id else None,
        ip_address=ip[:64] if ip else None,
        details=details or {},
    )
    db.add(entry)
    db.commit()
