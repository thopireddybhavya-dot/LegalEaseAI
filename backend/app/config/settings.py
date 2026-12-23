"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "LegalEase AI Backend"
    app_env: str = "development"
    debug: bool = False
    api_v1_prefix: str = "/api"

    database_url: str = "sqlite:///./legalease.db"

    jwt_secret_key: str = Field(default="")
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    upload_dir: str = "uploads"
    vector_store_dir: str = "vector_store"
    max_upload_size_mb: int = 20

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    rag_chunk_size: int = 900
    rag_chunk_overlap: int = 180
    rag_top_k: int = 6
    rag_min_similarity: float = 0.22

    redis_url: str = ""

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def resolved_upload_dir(self) -> Path:
        p = Path(self.upload_dir).resolve()
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_vector_dir(self) -> Path:
        p = Path(self.vector_store_dir).resolve()
        p.mkdir(parents=True, exist_ok=True)
        return p


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.jwt_secret_key:
        import secrets
        # Ephemeral per-process fallback for local dev only; configure JWT_SECRET_KEY in production.
        object.__setattr__(settings, "jwt_secret_key", secrets.token_urlsafe(48))
    return settings
