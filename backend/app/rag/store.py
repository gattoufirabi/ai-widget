"""ChromaDB access. Embeddings are computed by us (Ollama), never by Chroma."""
from dataclasses import dataclass
from pathlib import Path

import chromadb

DOCUMENTS = "documents"
SITE_PAGES = "site_pages"


@dataclass
class Hit:
    id: str
    text: str
    metadata: dict
    similarity: float  # cosine similarity, 1.0 = identical


class VectorStore:
    def __init__(self, path: Path | None = None):
        # path=None → in-memory store (tests)
        self.client = chromadb.PersistentClient(path=str(path)) if path else chromadb.EphemeralClient()

    def collection(self, name: str):
        return self.client.get_or_create_collection(
            name, configuration={"hnsw": {"space": "cosine"}}, embedding_function=None
        )

    def add(self, name: str, ids: list[str], texts: list[str], embeddings: list[list[float]], metadatas: list[dict]):
        if ids:
            self.collection(name).add(ids=ids, documents=texts, embeddings=embeddings, metadatas=metadatas)

    def delete_where(self, name: str, where: dict) -> None:
        self.collection(name).delete(where=where)

    def distinct(self, name: str, key: str) -> dict[str, dict]:
        """One metadata record per distinct value of `key` (e.g. one per document)."""
        result = self.collection(name).get(include=["metadatas"])
        out: dict[str, dict] = {}
        for meta in result["metadatas"] or []:
            out.setdefault(meta[key], meta)
        return out

    def count_where(self, name: str, where: dict) -> int:
        return len(self.collection(name).get(where=where, include=[])["ids"])

    def query(self, name: str, embedding: list[float], top_k: int) -> list[Hit]:
        col = self.collection(name)
        if col.count() == 0:
            return []
        res = col.query(
            query_embeddings=[embedding],
            n_results=min(top_k, col.count()),
            include=["documents", "metadatas", "distances"],
        )
        # Entries deleted by another process (CLI ingest/crawl while the API runs) can come back as
        # ids without document/metadata: skip them instead of failing the visitor's question.
        return [
            Hit(id=i, text=doc, metadata=meta, similarity=1.0 - dist)
            for i, doc, meta, dist in zip(res["ids"][0], res["documents"][0], res["metadatas"][0], res["distances"][0])
            if doc is not None and meta is not None
        ]
