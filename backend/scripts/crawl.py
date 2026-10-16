"""Crawl the website into the vector store (only changed pages are re-embedded).

    .venv\\Scripts\\python backend\\scripts\\crawl.py                        # uses SITE_URL from .env
    .venv\\Scripts\\python backend\\scripts\\crawl.py https://www.example.com/
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from app.config import get_settings  # noqa: E402
from app.llm import OllamaClient  # noqa: E402
from app.rag.crawl_site import index_site  # noqa: E402
from app.rag.store import SITE_PAGES, VectorStore  # noqa: E402


def main() -> int:
    settings = get_settings()
    site = sys.argv[1] if len(sys.argv) > 1 else settings.site_url
    store = VectorStore(settings.chroma_path)

    print(f"Site      : {site}\nVector DB : {settings.chroma_path}\n")
    t = time.perf_counter()
    r = index_site(site, store, OllamaClient(settings), settings)
    for err in r.errors:
        print(f"  error: {err}")
    print(f"{r.pages} page(s), {r.entries} entries: {r.added} embedded, {r.unchanged} unchanged, "
          f"{r.removed} removed in {time.perf_counter() - t:.1f}s")

    entries = store.collection(SITE_PAGES).get(include=["metadatas"])["metadatas"]
    for url in sorted({m["url"] for m in entries}):
        print(f"  {url}")
    return 1 if r.pages == 0 else 0


if __name__ == "__main__":
    sys.exit(main())
