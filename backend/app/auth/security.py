"""JWT authentication, bcrypt password hashing, token revocation, and RBAC dependencies."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config.settings import get_settings
from app.database.session import get_db
from app.models.entities import User, UserRole

PUBLIC_GUEST_EMAIL = "guest@public.legalease.local"

settings = get_settings()
bearer_scheme = HTTPBearer(auto_error=False)

# In-memory revoked token JTI store (use Redis when REDIS_URL is configured)
_revoked_jtis: set[str] = set()
_redis_client = None


def _get_redis():
    global _redis_client
    if _redis_client is None and settings.redis_url:
        try:
            import redis

            _redis_client = redis.from_url(settings.redis_url, decode_responses=True)
        except Exception:
            _redis_client = False
    return _redis_client if _redis_client else None


def revoke_token(jti: str, ttl_seconds: int = 86400 * 7) -> None:
    if not jti:
        return
    r = _get_redis()
    if r:
        try:
            r.setex(f"revoked:{jti}", ttl_seconds, "1")
            return
        except Exception:
            pass
    _revoked_jtis.add(jti)


def is_token_revoked(jti: str) -> bool:
    if not jti:
        return True
    r = _get_redis()
    if r:
        try:
            return bool(r.exists(f"revoked:{jti}"))
        except Exception:
            pass
    return jti in _revoked_jtis


def hash_password(plain_password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except ValueError:
        return False


def create_token(
    subject: str,
    role: str,
    token_type: str,
    expires_delta: timedelta,
) -> tuple[str, str]:
    now = datetime.now(timezone.utc)
    jti = str(uuid.uuid4())
    payload = {
        "sub": subject,
        "role": role,
        "type": token_type,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    encoded = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return encoded, jti


def create_token_pair(user: User) -> dict[str, str | int]:
    access_delta = timedelta(minutes=settings.access_token_expire_minutes)
    refresh_delta = timedelta(days=settings.refresh_token_expire_days)
    access_token, _ = create_token(user.id, user.role.value, "access", access_delta)
    refresh_token, _ = create_token(user.id, user.role.value, "refresh", refresh_delta)
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": int(access_delta.total_seconds()),
    }


def decode_token(token: str, expected_type: str = "access") -> dict:
    try:
        payload = jwt.decode(
            token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm]
        )
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc

    if payload.get("type") != expected_type:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type.",
        )
    jti = payload.get("jti", "")
    if is_token_revoked(jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked. Please sign in again.",
        )
    return payload


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials required.",
        )
    payload = decode_token(credentials.credentials, expected_type="access")
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject."
        )
    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found or inactive.",
        )
    return user


def get_public_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve authenticated JWT user when provided, otherwise use a scoped public guest account.

    This enables public no-login access to analysis endpoints while preserving strict
    token validation if credentials are supplied and keeping admin endpoints locked down.
    """
    if credentials and credentials.credentials:
        return get_current_user(credentials, db)

    guest = db.query(User).filter(User.email == PUBLIC_GUEST_EMAIL).first()
    if guest:
        return guest

    guest = User(
        full_name="Public Guest",
        email=PUBLIC_GUEST_EMAIL,
        hashed_password=hash_password(secrets.token_urlsafe(32)),
        role=UserRole.USER,
        preferred_language="en",
        is_active=True,
    )
    db.add(guest)
    try:
        db.commit()
        db.refresh(guest)
        return guest
    except IntegrityError:
        db.rollback()
        existing = db.query(User).filter(User.email == PUBLIC_GUEST_EMAIL).first()
        if existing:
            return existing
        raise


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return current_user
