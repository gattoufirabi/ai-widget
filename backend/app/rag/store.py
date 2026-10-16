"""ChromaDB access. Embeddings are computed by us (Ollama or an embeddings API), never by Chroma."""
import logging
from dataclasses import dataclass
from pathlib import Path

import chromadb

DOCUMENTS = "documents"
SITE_PAGES = "site_pages"
log = logging.getLogger(__name__)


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

    def use_embedder(self, embedder_id: str) -> list[str]:
        """Record which model makes the vectors. Vectors from another model can't be compared with the
        stored ones (and may not even have the same size), so a collection built by another model is
        emptied: the next PDF sync and crawl rebuild it. Returns the emptied collections."""
        emptied = []
        for name in (DOCUMENTS, SITE_PAGES):
            col = self.collection(name)
            built_with = (col.metadata or {}).get("embedder")
            if built_with == embedder_id:
                continue
            # Indexes from before this check have no record: Ollama built them (the only option then)
            same = embedder_id.startswith("ollama:") if built_with is None else False
            if col.count() and not same:
                log.warning("Index %s was built with %s, now %s: emptied, it will be rebuilt",
                            name, built_with or "an Ollama model", embedder_id)
                self.client.delete_collection(name)
                col = self.collection(name)
                emptied.append(name)
            col.modify(metadata={"embedder": embedder_id})
        return emptied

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

    def count(self, name: str) -> int:
        return self.collection(name).count()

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


def open_store(settings) -> VectorStore:
    """The index for these settings, emptied first if another embedding model built it."""
    store = VectorStore(settings.chroma_path)
    store.use_embedder(settings.embedder_id)
    return store
