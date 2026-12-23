"""Document parser extracting title, sections, paragraphs, tables, headers, clause boundaries, and metadata."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List

from app.ocr.ocr_service import PageText, ocr_service

CLAUSE_HEADING_PATTERN = re.compile(
    r"^(?:\d+(?:\.\d+)*\.?\s+|SECTION\s+\d+[:.\s]+|ARTICLE\s+[IVX0-9]+[:.\s]+)?([A-Z][A-Za-z0-9 &/\-,()]{2,80})$"
)


@dataclass
class ParsedDocument:
    title: str
    pages: List[PageText]
    full_text: str
    is_scanned: bool
    sections: List[Dict[str, Any]] = field(default_factory=list)
    paragraphs: List[Dict[str, Any]] = field(default_factory=list)
    tables: List[Dict[str, Any]] = field(default_factory=list)
    headers: List[str] = field(default_factory=list)
    clause_boundaries: List[Dict[str, Any]] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_structure_dict(self) -> Dict[str, Any]:
        return {
            "title": self.title,
            "headers": self.headers[:40],
            "sections": self.sections[:60],
            "table_count": len(self.tables),
            "tables": self.tables[:20],
            "clause_boundaries": self.clause_boundaries[:80],
            "pages": [
                {"page_number": p.page_number, "used_ocr": p.used_ocr, "text": p.text}
                for p in self.pages
            ],
            "metadata": self.metadata,
        }


def _extract_pdf_pages_and_tables(file_path: Path) -> tuple[List[PageText], List[Dict[str, Any]], Dict[str, Any]]:
    import fitz
    import pdfplumber

    pages: List[PageText] = []
    tables: List[Dict[str, Any]] = []
    metadata: Dict[str, Any] = {}

    doc = fitz.open(str(file_path))
    try:
        metadata = {k: str(v) for k, v in (doc.metadata or {}).items() if v}
        for idx, page in enumerate(doc):
            raw = page.get_text("text") or ""
            if ocr_service.is_page_scanned(raw):
                try:
                    ocr_txt = ocr_service.ocr_pdf_page(page)
                    pages.append(PageText(page_number=idx + 1, text=ocr_txt, used_ocr=True))
                except Exception:
                    pages.append(PageText(page_number=idx + 1, text=raw.strip(), used_ocr=True))
            else:
                pages.append(PageText(page_number=idx + 1, text=raw.strip(), used_ocr=False))
    finally:
        doc.close()

    try:
        with pdfplumber.open(str(file_path)) as pdf:
            for idx, page in enumerate(pdf.pages):
                for tbl in page.extract_tables() or []:
                    if tbl:
                        tables.append({"page": idx + 1, "rows": tbl[:30]})
    except Exception:
        pass

    return pages, tables, metadata


def _extract_docx_pages_and_tables(file_path: Path) -> tuple[List[PageText], List[Dict[str, Any]], Dict[str, Any]]:
    from docx import Document as DocxDocument

    docx_doc = DocxDocument(str(file_path))
    blocks = [p.text.strip() for p in docx_doc.paragraphs if p.text and p.text.strip()]
    tables: List[Dict[str, Any]] = []
    for t_idx, table in enumerate(docx_doc.tables):
        rows = [[cell.text.strip() for cell in row.cells] for row in table.rows]
        tables.append({"page": 1, "table_index": t_idx + 1, "rows": rows[:30]})

    joined = "\n\n".join(blocks)
    pages = _paginate_text(joined)
    props = docx_doc.core_properties
    meta = {
        "author": props.author or "",
        "title": props.title or "",
        "subject": props.subject or "",
    }
    return pages, tables, {k: v for k, v in meta.items() if v}


def _paginate_text(text: str, page_chars: int = 2800) -> List[PageText]:
    marker_split = re.split(r"---\s*PAGE\s+(\d+)\s*---", text, flags=re.IGNORECASE)
    if len(marker_split) > 2:
        pages: List[PageText] = []
        for i in range(1, len(marker_split), 2):
            pnum = int(marker_split[i])
            body = marker_split[i + 1].strip()
            if body:
                pages.append(PageText(page_number=pnum, text=body, used_ocr=False))
        if pages:
            return pages

    cleaned = text.strip()
    if not cleaned:
        return [PageText(page_number=1, text="", used_ocr=False)]

    pages = []
    offset = 0
    page_num = 1
    while offset < len(cleaned):
        end = min(offset + page_chars, len(cleaned))
        if end < len(cleaned):
            break_pos = cleaned.rfind("\n\n", offset, end)
            if break_pos > offset + 600:
                end = break_pos
        pages.append(PageText(page_number=page_num, text=cleaned[offset:end].strip(), used_ocr=False))
        offset = end
        page_num += 1
    return pages


def _detect_structure(pages: List[PageText]) -> tuple[str, List[str], List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    headers: List[str] = []
    sections: List[Dict[str, Any]] = []
    paragraphs: List[Dict[str, Any]] = []
    boundaries: List[Dict[str, Any]] = []
    detected_title = ""

    current_heading = "Preamble"
    current_lines: List[str] = []
    current_page = 1

    def flush_section():
        if not current_lines:
            return
        body = "\n".join(current_lines).strip()
        if body:
            sections.append({"heading": current_heading, "page": current_page, "text": body})
            boundaries.append(
                {
                    "title": current_heading,
                    "page": current_page,
                    "start_char": 0,
                    "length": len(body),
                }
            )

    for p in pages:
        for raw_line in p.text.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            if not detected_title and len(line) <= 120:
                detected_title = line

            is_numbered_heading = bool(
                re.match(r"^(\d+(?:\.\d+)?\.?\s+[A-Z]|SECTION\s+\d+|ARTICLE\s+[IVX0-9]+)", line)
            )
            is_all_caps = line.isupper() and 3 <= len(line) <= 72 and not line.endswith(".")

            if is_numbered_heading or is_all_caps:
                flush_section()
                headers.append(line)
                current_heading = line
                current_page = p.page_number
                current_lines = []
            else:
                current_lines.append(line)
                paragraphs.append({"page": p.page_number, "text": line})

    flush_section()
    return detected_title or "Untitled Legal Document", headers, sections, paragraphs, boundaries


def parse_document_file(file_path: Path, file_type: str, fallback_title: str) -> ParsedDocument:
    tables: List[Dict[str, Any]] = []
    metadata: Dict[str, Any] = {}

    if file_type == "pdf":
        pages, tables, metadata = _extract_pdf_pages_and_tables(file_path)
    elif file_type == "docx":
        pages, tables, metadata = _extract_docx_pages_and_tables(file_path)
    elif file_type in {"png", "jpeg"}:
        pages = ocr_service.extract_image_file(file_path)
        metadata = {"ocr_engine": "EasyOCR"}
    else:
        raw = file_path.read_text(encoding="utf-8", errors="ignore")
        pages = _paginate_text(raw)

    is_scanned = any(p.used_ocr for p in pages)
    full_text = "\n\n".join(f"[Page {p.page_number}]\n{p.text}" for p in pages if p.text.strip())
    detected_title, headers, sections, paragraphs, boundaries = _detect_structure(pages)

    return ParsedDocument(
        title=metadata.get("title") or detected_title or fallback_title,
        pages=pages,
        full_text=full_text,
        is_scanned=is_scanned,
        sections=sections,
        paragraphs=paragraphs,
        tables=tables,
        headers=headers,
        clause_boundaries=boundaries,
        metadata={**metadata, "page_count": len(pages), "char_count": len(full_text)},
    )
