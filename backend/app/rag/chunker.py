from __future__ import annotations

import hashlib
import re

from app.schemas.rag import DocumentChunk, DocumentMetadata

SECTION_HEADER_RE = re.compile(
    r"^(?:Item\s+\d+[A-Z]?\.?|PART\s+[IVX]+|Prepared\s+Remarks|Q&A\s+Session|"
    r"Risk\s+Factors|Management'?s\s+Discussion|Financial\s+Highlights|Guidance|"
    r"Segment\s+Results|Capital\s+Allocation)\b.*$",
    re.IGNORECASE | re.MULTILINE,
)


def _estimate_tokens(text: str) -> int:
    return max(1, len(text.split()) * 4 // 3)


def chunk_financial_document(
    doc_id: str,
    title: str,
    content: str,
    metadata: DocumentMetadata,
    max_chars: int = 1200,
    overlap_chars: int = 180,
) -> list[DocumentChunk]:
    """
    Split a financial filing or transcript into overlapping, section-aware chunks.
    Preserves SEC Item headers / transcript sections in chunk metadata.
    """
    cleaned = re.sub(r"\r\n?", "\n", content).strip()
    if not cleaned:
        return []

    paragraphs = [p.strip() for p in re.split(r"\n{2,}", cleaned) if p.strip()]
    chunks: list[DocumentChunk] = []
    current_section = metadata.section or "General"
    buffer = ""

    def _flush(text_block: str, section_name: str, idx: int) -> None:
        if not text_block.strip():
            return
        chunk_hash = hashlib.sha256(f"{doc_id}:{idx}:{text_block[:64]}".encode()).hexdigest()[:16]
        chunk_meta = metadata.model_copy(update={"section": section_name})
        chunks.append(
            DocumentChunk(
                chunk_id=f"{doc_id}_{idx}_{chunk_hash}",
                doc_id=doc_id,
                title=title,
                content=text_block.strip(),
                metadata=chunk_meta,
                chunk_index=idx,
                token_estimate=_estimate_tokens(text_block),
            )
        )

    for para in paragraphs:
        header_match = SECTION_HEADER_RE.match(para)
        if header_match and len(para) < 120:
            if buffer.strip():
                _flush(buffer, current_section, len(chunks))
                buffer = ""
            current_section = para.strip().rstrip(":")
            continue

        if len(buffer) + len(para) + 2 <= max_chars:
            buffer = f"{buffer}\n\n{para}".strip() if buffer else para
        else:
            if buffer.strip():
                _flush(buffer, current_section, len(chunks))
                tail = buffer[-overlap_chars:] if overlap_chars > 0 else ""
                buffer = f"{tail}\n\n{para}".strip() if tail else para
            else:
                # Single oversized paragraph: split on sentences/length
                start = 0
                while start < len(para):
                    end = min(len(para), start + max_chars)
                    _flush(para[start:end], current_section, len(chunks))
                    if end >= len(para):
                        break
                    start = max(start + 1, end - overlap_chars)
                buffer = ""

    if buffer.strip():
        _flush(buffer, current_section, len(chunks))

    return chunks

