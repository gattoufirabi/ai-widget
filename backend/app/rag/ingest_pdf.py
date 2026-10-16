"""PDF → chunks → embeddings → Chroma. Idempotent: keyed by filename, versioned by content hash."""
import hashlib
import logging
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol

from app.config import Settings
from app.rag.chunking import chunk_text
from app.rag.pdf import OcrConfig, extract_pdf
from app.rag.store import DOCUMENTS, VectorStore

log = logging.getLogger(__name__)

# Bump when extraction/cleaning/chunking logic changes: every PDF is then re-indexed on next sync.
# One ingestion at a time (admin upload/re-index and the maintenance loop share it)
INGEST_LOCK = threading.Lock()

PIPELINE_VERSION = 10  # 5-6, 10: titles from file names (embedded titles unreliable); 7-9: OCR of scanned pages


def pipeline_signature(settings: Settings) -> str:
    ocr = ocr_config(settings)
    ocr_part = f"|ocr:{ocr.languages}" if ocr else ""  # turning OCR on re-reads scanned documents
    preset = f"|preset:{settings.site_preset}"  # the preset changes document titles
    return (f"v{PIPELINE_VERSION}|{settings.chunk_max_chars}|{settings.chunk_overlap_chars}|{settings.embed_model}"
            f"{ocr_part}{preset}")


def ocr_config(settings: Settings) -> OcrConfig | None:
    """OCR settings if usable: every requested language has its .traineddata file."""
    if not settings.ocr_tessdata_dir:
        return None
    folder = settings.resolve(settings.ocr_tessdata_dir)
    missing = [lang for lang in settings.ocr_languages.split("+") if not (folder / f"{lang}.traineddata").exists()]
    if missing:
        log.warning("OCR disabled: no %s.traineddata in %s", ", ".join(missing), folder)
        return None
    return OcrConfig(str(folder), settings.ocr_languages, settings.ocr_dpi)


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]: ...


@dataclass
class IngestResult:
    filename: str
    status: str  # added | updated | unchanged | no_text
    chunks: int = 0
    pages: int = 0
    empty_pages: list[int] = field(default_factory=list)
    ocr_pages: list[int] = field(default_factory=list)  # pages read with OCR


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def doc_key(path: Path, root: Path) -> str:
    """Stable document id: path relative to the PDF folder, with forward slashes."""
    return path.resolve().relative_to(root.resolve()).as_posix()


def ingest_file(path: Path, root: Path, store: VectorStore, embedder: Embedder, settings: Settings) -> IngestResult:
    filename = doc_key(path, root)
    sha = file_sha256(path)
    pipeline = pipeline_signature(settings)

    existing = store.distinct(DOCUMENTS, "filename").get(filename)
    if existing and existing.get("sha256") == sha and existing.get("pipeline") == pipeline:
        return IngestResult(filename, "unchanged", chunks=store.count_where(DOCUMENTS, {"filename": filename}))

    doc = extract_pdf(path, ocr_config(settings), fund_titles=settings.site_preset == "finance")
    ids, texts, embed_inputs, metas = [], [], [], []
    ingested_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for page in doc.pages:
        for i, chunk in enumerate(chunk_text(page.text, settings.chunk_max_chars, settings.chunk_overlap_chars)):
            ids.append(f"{sha[:16]}:{page.number}:{i}")
            texts.append(chunk)
            # The title gives each chunk context ("which document is this?") for retrieval.
            embed_inputs.append(f"{doc.title}\n{chunk}")
            metas.append({
                "filename": filename,
                "title": doc.title,
                "page": page.number,
                "chunk": i,
                "sha256": sha,
                "pipeline": pipeline,
                "ocr": page.ocr,  # text read from a scanned page (may contain recognition errors)
                "ingested_at": ingested_at,
            })

    if doc.empty_pages:
        hint = "OCR found no text either" if ocr_config(settings) else "scanned? set OCR_TESSDATA_DIR to read them"
        log.warning("%s: %d page(s) without text (%s): %s", filename, len(doc.empty_pages), hint, doc.empty_pages)

    # Embed before deleting the old version, so a failure leaves the previous version searchable.
    embeddings = embedder.embed(embed_inputs) if embed_inputs else []
    if existing:
        store.delete_where(DOCUMENTS, {"filename": filename})
    store.add(DOCUMENTS, ids, texts, embeddings, metas)

    if not ids:
        status = "no_text"
    else:
        status = "updated" if existing else "added"
    return IngestResult(filename, status, chunks=len(ids), pages=len(doc.pages) + len(doc.empty_pages),
                        empty_pages=doc.empty_pages, ocr_pages=[p.number for p in doc.pages if p.ocr])


def remove_document(filename: str, store: VectorStore) -> None:
    store.delete_where(DOCUMENTS, {"filename": filename})


def sync_folder(root: Path, store: VectorStore, embedder: Embedder, settings: Settings) -> list[IngestResult]:
    """Make the index match the folder: ingest new/changed PDFs, drop deleted ones."""
    root.mkdir(parents=True, exist_ok=True)
    results = []
    on_disk = set()
    for path in sorted(root.rglob("*.pdf"), key=lambda p: p.as_posix().lower()):
        on_disk.add(doc_key(path, root))
        try:
            results.append(ingest_file(path, root, store, embedder, settings))
        except Exception as exc:  # one bad PDF must not stop the others
            log.exception("Failed to ingest %s", path)
            results.append(IngestResult(doc_key(path, root), f"error: {exc}"))

    for filename in set(store.distinct(DOCUMENTS, "filename")) - on_disk:
        remove_document(filename, store)
        results.append(IngestResult(filename, "removed"))
    return results
