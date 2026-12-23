"""Pydantic request and response schemas for LegalEase AI REST API."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    preferred_language: Literal["en", "te", "hi", "ta"] = "en"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    email: EmailStr
    role: str
    preferred_language: str
    is_active: bool
    created_at: datetime


# ---------- Documents ----------
class DocumentUploadResponse(BaseModel):
    document_id: str
    document_type: str
    classification_confidence: float
    upload_time: datetime
    processing_status: str
    is_scanned: bool
    page_count: int
    filename: str


class DocumentListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    original_filename: str
    file_type: str
    file_size_bytes: int
    document_type: str
    classification_confidence: float
    processing_status: str
    is_scanned: bool
    page_count: int
    uploaded_at: datetime


class DocumentDetailResponse(DocumentListItem):
    extracted_text: str
    parsed_structure: Dict[str, Any]
    short_summary: str
    bullet_summary: List[str]
    executive_summary: str
    key_points: List[str]
    rights: List[Dict[str, Any]]
    responsibilities: List[Dict[str, Any]]


# ---------- Clauses & Plain Language ----------
class ClauseItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    clause_name: str
    title: str
    original_text: str
    page_number: int
    confidence: float


class ClauseDetectionResponse(BaseModel):
    document_id: str
    total_clauses: int
    clauses: List[ClauseItem]


class SimplifiedClauseItem(BaseModel):
    clause_id: str
    clause_name: str
    original_clause: str
    simple_explanation: str
    real_world_example: str
    difficulty_level: Literal["Easy", "Medium", "Hard"]
    page_number: int


class SimplifyResponse(BaseModel):
    document_id: str
    clauses: List[SimplifiedClauseItem]


# ---------- Risk Analysis ----------
class RiskyClauseHighlight(BaseModel):
    clause_id: Optional[str] = None
    clause_name: str
    risk_level: Literal["High", "Medium", "Low"]
    page_number: int
    reason: str
    recommendation: str
    excerpt: str


class RiskAnalysisResponse(BaseModel):
    document_id: str
    overall_risk_score: float = Field(..., ge=0, le=100)
    risk_level: Literal["High", "Medium", "Low"]
    high_risk_count: int
    medium_risk_count: int
    low_risk_count: int
    reasons: List[str]
    recommendations: List[str]
    highlighted_risky_clauses: List[RiskyClauseHighlight]


# ---------- Rights, Responsibilities, Deadlines ----------
class ObligationItem(BaseModel):
    title: str
    description: str
    clause_reference: str
    page_number: int


class RightsResponse(BaseModel):
    document_id: str
    rights: List[ObligationItem]


class ResponsibilitiesResponse(BaseModel):
    document_id: str
    responsibilities: List[ObligationItem]


class DeadlineItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    deadline_type: str
    label: str
    date_value: str
    details: str
    page_number: int


class DeadlinesResponse(BaseModel):
    document_id: str
    deadlines: List[DeadlineItem]


# ---------- Summary ----------
class SummaryResponse(BaseModel):
    document_id: str
    short_summary: str
    bullet_summary: List[str]
    executive_summary: str
    key_points: List[str]


# ---------- RAG Chat ----------
class ChatRequest(BaseModel):
    document_id: str = Field(..., min_length=1, max_length=64)
    question: str = Field(..., min_length=2, max_length=1500)


class CitationSource(BaseModel):
    page: int
    clause: str
    excerpt: str


class ChatResponse(BaseModel):
    answer: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    grounded: bool = True
    sources: List[CitationSource]


# ---------- Search ----------
class SearchMatch(BaseModel):
    document_id: str
    page: int
    clause: str
    snippet: str
    highlighted_snippet: str


class SearchResponse(BaseModel):
    query: str
    total_matches: int
    matches: List[SearchMatch]


# ---------- Comparison ----------
class CompareRequest(BaseModel):
    document_a_id: str = Field(..., min_length=1, max_length=64)
    document_b_id: str = Field(..., min_length=1, max_length=64)


class ClauseDiff(BaseModel):
    clause_name: str
    change_type: Literal["added", "removed", "modified"]
    document_a_text: str
    document_b_text: str
    document_a_page: Optional[int] = None
    document_b_page: Optional[int] = None
    risk_difference: str


class CompareResponse(BaseModel):
    document_a_id: str
    document_b_id: str
    added_clauses: List[ClauseDiff]
    removed_clauses: List[ClauseDiff]
    modified_clauses: List[ClauseDiff]
    risk_differences: List[str]


# ---------- Glossary & Translate ----------
class GlossaryResponse(BaseModel):
    term: str
    definition: str
    simple_explanation: str
    real_world_example: str


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=12000)
    target_language: Literal["en", "te", "hi", "ta", "English", "Telugu", "Hindi", "Tamil"]


class TranslateResponse(BaseModel):
    source_text: str
    translated_text: str
    target_language: str


# ---------- Admin ----------
class AdminStatisticsResponse(BaseModel):
    total_users: int
    active_users: int
    total_documents: int
    scanned_documents: int
    total_clauses: int
    total_chat_queries: int
    total_reports_generated: int
    documents_by_type: Dict[str, int]
    risk_distribution: Dict[str, int]


class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: Optional[str]
    action: str
    resource_type: str
    resource_id: Optional[str]
    ip_address: Optional[str]
    details: Dict[str, Any]
    created_at: datetime
