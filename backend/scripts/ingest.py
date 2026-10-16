"""Sync the PDF folder into the vector store (add new/changed PDFs, remove deleted ones).

    .venv\\Scripts\\python backend\\scripts\\ingest.py            # uses PDF_DIR from .env
    .venv\\Scripts\\python backend\\scripts\\ingest.py path\\to\\pdfs
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings  # noqa: E402
from app.llm import OllamaClient  # noqa: E402
from app.rag.ingest_pdf import sync_folder  # noqa: E402
from app.rag.store import DOCUMENTS, VectorStore  # noqa: E402


def main() -> int:
    settings = get_settings()
    root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else settings.pdf_path
    store = VectorStore(settings.chroma_path)

    print(f"PDF folder : {root}\nVector DB  : {settings.chroma_path}\n")
    t = time.perf_counter()
    results = sync_folder(root, store, OllamaClient(settings), settings)

    for r in results:
        extra = f"  (pages without text: {r.empty_pages})" if r.empty_pages else ""
        extra += f"  ({len(r.ocr_pages)} page(s) read with OCR)" if r.ocr_pages else ""
        print(f"  {r.status:<10} {r.chunks:>4} chunks  {r.filename}{extra}")
    print(f"\n{len(results)} file(s) in {time.perf_counter() - t:.1f}s; "
          f"{store.collection(DOCUMENTS).count()} chunks in index")
    return 1 if any(r.status.startswith("error") for r in results) else 0


if __name__ == "__main__":
    sys.exit(main())
