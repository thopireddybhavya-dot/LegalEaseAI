"""OCR service using EasyOCR and PyMuPDF for scanned PDFs and legal document images."""

from __future__ import annotations

import io
from dataclasses import dataclass
from pathlib import Path
from typing import List

import numpy as np
from PIL import Image


@dataclass
class PageText:
    page_number: int
    text: str
    used_ocr: bool = False


class OCRService:
    """Lazy-loading EasyOCR wrapper with automatic scanned-page detection."""

    def __init__(self, languages: List[str] | None = None) -> None:
        self.languages = languages or ["en"]
        self._reader = None

    def _get_reader(self):
        if self._reader is None:
            import easyocr  # Imported lazily to keep API startup fast

            self._reader = easyocr.Reader(self.languages, gpu=False)
        return self._reader

    def extract_text_from_image_bytes(self, image_bytes: bytes) -> str:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        np_img = np.array(image)
        reader = self._get_reader()
        lines = reader.readtext(np_img, detail=0, paragraph=True)
        return "\n".join(line.strip() for line in lines if line and line.strip())

    def extract_image_file(self, file_path: Path) -> List[PageText]:
        text = self.extract_text_from_image_bytes(file_path.read_bytes())
        return [PageText(page_number=1, text=text, used_ocr=True)]

    def is_page_scanned(self, raw_text: str, min_chars: int = 40) -> bool:
        return len((raw_text or "").strip()) < min_chars

    def ocr_pdf_page(self, page) -> str:
        """Render a PyMuPDF page at 220 DPI and extract text via EasyOCR."""
        import fitz

        matrix = fitz.Matrix(220 / 72, 220 / 72)
        pix = page.get_pixmap(matrix=matrix, alpha=False)
        img_bytes = pix.tobytes("png")
        return self.extract_text_from_image_bytes(img_bytes)


ocr_service = OCRService()
