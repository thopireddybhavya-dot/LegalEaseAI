"""OpenAI-compatible LLM service client configured solely via environment variables."""

from __future__ import annotations

import json
import re
from typing import Any, Dict, Optional

from app.config.settings import get_settings


class LLMService:
    """Thin wrapper over OpenAI / compatible chat-completion endpoints."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._client = None

    def is_configured(self) -> bool:
        return bool(self.settings.openai_api_key.strip())

    def _get_client(self):
        if not self.is_configured():
            return None
        if self._client is None:
            from openai import OpenAI

            self._client = OpenAI(
                api_key=self.settings.openai_api_key,
                base_url=self.settings.openai_base_url,
            )
        return self._client

    def complete_json(self, system_prompt: str, user_prompt: str) -> Optional[Dict[str, Any]]:
        client = self._get_client()
        if client is None:
            return None
        try:
            response = client.chat.completions.create(
                model=self.settings.openai_model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
            )
            raw = response.choices[0].message.content or ""
            cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.IGNORECASE)
            return json.loads(cleaned)
        except Exception:
            return None

    def complete_text(self, system_prompt: str, user_prompt: str) -> Optional[str]:
        client = self._get_client()
        if client is None:
            return None
        try:
            response = client.chat.completions.create(
                model=self.settings.openai_model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.2,
            )
            return (response.choices[0].message.content or "").strip()
        except Exception:
            return None


llm_service = LLMService()
