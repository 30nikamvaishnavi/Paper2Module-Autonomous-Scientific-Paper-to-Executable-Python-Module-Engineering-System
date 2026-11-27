from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any, Dict, List

import fitz  # PyMuPDF
import pdfplumber

MATH_LINE_RE = re.compile(
    r"([=≈≤≥≠±∑∏∫∂∇√∞∈∉⊂⊆∪∩→⇒⇔]|\\[a-zA-Z]+|\b(?:sin|cos|exp|log|ln|sqrt)\b)"
)


def extract_pdf_with_evidence(pdf_path: Path) -> Dict[str, Any]:
    raw_bytes = pdf_path.read_bytes()
    if not raw_bytes.startswith(b"%PDF-"):
        raise ValueError("Invalid PDF signature: missing %PDF- header.")

    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    pages: List[Dict[str, Any]] = []
    math_candidates: List[Dict[str, Any]] = []
    tables: List[Dict[str, Any]] = []
    warnings: List[str] = []

    doc = fitz.open(pdf_path)
    try:
        metadata = dict(doc.metadata or {})
        total_chars = 0
        for idx, page in enumerate(doc, start=1):
            text = page.get_text("text") or ""
            total_chars += len(text)
            pages.append({
                "page_number": idx,
                "text": text,
                "char_count": len(text),
            })
            for line in text.splitlines():
                stripped = line.strip()
                if 5 <= len(stripped) <= 240 and MATH_LINE_RE.search(stripped):
                    math_candidates.append({"page_number": idx, "expression": stripped})
    finally:
        doc.close()

    with pdfplumber.open(pdf_path) as plumber_pdf:
        for idx, page in enumerate(plumber_pdf.pages, start=1):
            extracted_tables = page.extract_tables() or []
            for tbl in extracted_tables:
                tables.append({
                    "page_number": idx,
                    "row_count": len(tbl),
                    "rows": tbl[:10],
                })

    avg_chars = total_chars / max(len(pages), 1)
    is_scanned = len(pages) > 0 and avg_chars < 80
    if is_scanned:
        warnings.append(
            f"Low selectable text ({avg_chars:.1f} chars/page). Document appears scanned; OCR fallback recommended."
        )

    return {
        "sha256": sha256,
        "page_count": len(pages),
        "is_scanned": is_scanned,
        "pdf_metadata": metadata,
        "pages": pages,
        "math_candidates": math_candidates,
        "tables": tables,
        "extraction_warnings": warnings,
    }
