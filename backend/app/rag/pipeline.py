"""Grounded Retrieval-Augmented Generation (RAG) pipeline using LangChain, Sentence Transformers, and FAISS."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sqlalchemy.orm import Session

from app.config.settings import get_settings
from app.models.entities import Document, DocumentChunk, EmbeddingRecord
from app.services.llm_service import llm_service


class GroundedRAGPipeline:
    """Per-document FAISS vector store with strict evidence-only generation."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._embedder = None
        self.splitter = RecursiveCharacterTextSplitter(
            chunk_size=self.settings.rag_chunk_size,
            chunk_overlap=self.settings.rag_chunk_overlap,
            separators=["\n\n", "\n", ". ", " ", ""],
        )

    def _get_embedder(self):
        if self._embedder is None:
            from sentence_transformers import SentenceTransformer

            self._embedder = SentenceTransformer(self.settings.embedding_model)
        return self._embedder

    def _index_path(self, document_id: str) -> Path:
        return self.settings.resolved_vector_dir / f"{document_id}.faiss"

    def _meta_path(self, document_id: str) -> Path:
        return self.settings.resolved_vector_dir / f"{document_id}.meta.json"

    def embed_texts(self, texts: List[str]) -> np.ndarray:
        model = self._get_embedder()
        vecs = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
        return np.asarray(vecs, dtype="float32")

    def index_document(
        self,
        db: Session,
        document: Document,
        pages: List[Dict[str, Any]],
    ) -> int:
        """Split document pages into chunks, embed them, store in FAISS and SQL tables."""
        import faiss

        # Clear any existing chunks/embeddings for re-indexing
        db.query(EmbeddingRecord).filter(EmbeddingRecord.document_id == document.id).delete()
        db.query(DocumentChunk).filter(DocumentChunk.document_id == document.id).delete()
        db.flush()

        chunk_payloads: List[Dict[str, Any]] = []
        current_clause = "General"
        idx = 0

        for page in pages:
            pnum = int(page.get("page_number", 1))
            text = (page.get("text") or "").strip()
            if not text:
                continue

            for split_text in self.splitter.split_text(text):
                first_line = split_text.splitlines()[0].strip()
                if re.match(r"^(\d+(?:\.\d+)?\.?\s+[A-Z]|SECTION\s+\d+|ARTICLE\s+[IVX0-9]+)", first_line):
                    current_clause = first_line[:110]
                chunk_payloads.append(
                    {
                        "chunk_index": idx,
                        "page_number": pnum,
                        "clause_name": current_clause,
                        "content": split_text,
                    }
                )
                idx += 1

        if not chunk_payloads:
            return 0

        db_chunks: List[DocumentChunk] = []
        for cp in chunk_payloads:
            c = DocumentChunk(
                document_id=document.id,
                chunk_index=cp["chunk_index"],
                page_number=cp["page_number"],
                clause_name=cp["clause_name"],
                content=cp["content"],
                char_count=len(cp["content"]),
            )
            db.add(c)
            db_chunks.append(c)
        db.flush()

        vectors = self.embed_texts([cp["content"] for cp in chunk_payloads])
        dim = int(vectors.shape[1])

        index = faiss.IndexFlatIP(dim)  # Cosine similarity on normalized embeddings
        index.add(vectors)
        faiss.write_index(index, str(self._index_path(document.id)))

        meta = [
            {
                "vector_id": i,
                "chunk_id": db_chunks[i].id,
                "page_number": chunk_payloads[i]["page_number"],
                "clause_name": chunk_payloads[i]["clause_name"],
                "content": chunk_payloads[i]["content"],
            }
            for i in range(len(chunk_payloads))
        ]
        self._meta_path(document.id).write_text(json.dumps(meta), encoding="utf-8")

        for i, chunk_obj in enumerate(db_chunks):
            db.add(
                EmbeddingRecord(
                    document_id=document.id,
                    chunk_id=chunk_obj.id,
                    vector_index_id=i,
                    model_name=self.settings.embedding_model,
                    dimension=dim,
                    store_backend="faiss",
                )
            )
        db.commit()
        return len(db_chunks)

    def delete_document_vectors(self, document_id: str) -> None:
        for path in (self._index_path(document_id), self._meta_path(document_id)):
            if path.exists():
                try:
                    path.unlink()
                except Exception:
                    pass

    def retrieve(self, document_id: str, question: str, top_k: int | None = None) -> List[Tuple[Dict[str, Any], float]]:
        import faiss

        k = top_k or self.settings.rag_top_k
        idx_path = self._index_path(document_id)
        meta_path = self._meta_path(document_id)
        if not idx_path.exists() or not meta_path.exists():
            return []

        index = faiss.read_index(str(idx_path))
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        q_vec = self.embed_texts([question])
        scores, indices = index.search(q_vec, min(k, len(meta)))

        results: List[Tuple[Dict[str, Any], float]] = []
        for score, vec_idx in zip(scores[0], indices[0]):
            if vec_idx < 0 or vec_idx >= len(meta):
                continue
            sim = float(max(0.0, score))
            if sim >= self.settings.rag_min_similarity:
                results.append((meta[vec_idx], sim))
        return results

    def answer_question(self, document_id: str, question: str) -> Dict[str, Any]:
        retrieved = self.retrieve(document_id, question)
        if not retrieved:
            return {
                "answer": "I could not find supporting evidence for this question in the uploaded document. To avoid speculation, I cannot answer beyond the contract text.",
                "confidence": 0.0,
                "grounded": False,
                "sources": [],
            }

        context_blocks = [
            f"[Source {i + 1} | Page {item['page_number']} | Clause: {item['clause_name']} | Relevance: {score:.2f}]\n{item['content']}"
            for i, (item, score) in enumerate(retrieved)
        ]
        context_text = "\n\n".join(context_blocks)

        system_prompt = (
            "You are LegalEase AI's Grounded Legal Assistant. "
            "Answer ONLY using facts stated verbatim in the provided contract excerpts. "
            "If the excerpts lack sufficient evidence, explicitly refuse to speculate and set grounded=false. "
            "Always return valid JSON with keys: answer (string), confidence (float 0.0-1.0), grounded (bool), "
            "sources (array of {page:int, clause:string, excerpt:string})."
        )
        user_prompt = f"Question: {question}\n\nRetrieved Context:\n{context_text}"

        parsed = llm_service.complete_json(system_prompt, user_prompt)
        if not parsed:
            top_item, top_score = retrieved[0]
            return {
                "answer": (
                    f"Based on {top_item['clause_name']} (Page {top_item['page_number']}): "
                    f"{top_item['content'][:600]}"
                ),
                "confidence": round(min(0.95, top_score), 2),
                "grounded": True,
                "sources": [
                    {
                        "page": int(item["page_number"]),
                        "clause": str(item["clause_name"]),
                        "excerpt": str(item["content"][:400]),
                    }
                    for item, _ in retrieved[:3]
                ],
            }

        sources = [
            {
                "page": int(s.get("page", retrieved[0][0]["page_number"])),
                "clause": str(s.get("clause", "General"))[:120],
                "excerpt": str(s.get("excerpt", ""))[:600],
            }
            for s in (parsed.get("sources") or [])[:5]
        ]
        return {
            "answer": str(parsed.get("answer", "")),
            "confidence": round(max(0.0, min(1.0, float(parsed.get("confidence", 0.0)))), 2),
            "grounded": bool(parsed.get("grounded", bool(sources))),
            "sources": sources,
        }


rag_pipeline = GroundedRAGPipeline()
