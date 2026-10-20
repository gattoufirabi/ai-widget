"""Background upkeep, started with the app: purge old conversation logs, re-crawl the website, and
re-index the PDFs when their index is empty (e.g. emptied because the embedding model changed)."""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

from starlette.concurrency import run_in_threadpool

from app.config import Settings
from app.conversation_log import ConversationLog
from app.llm import OllamaClient
from app.rag.crawl_site import CRAWL_LOCK, index_site
from app.rag.ingest_pdf import INGEST_LOCK, sync_folder
from app.rag.store import DOCUMENTS, SITE_PAGES, VectorStore

log = logging.getLogger(__name__)
CHECK_EVERY_SECONDS = 3600


def last_crawl(store: VectorStore) -> datetime | None:
    metas = store.collection(SITE_PAGES).get(include=["metadatas"])["metadatas"] or []
    stamps = [m["crawled_at"] for m in metas if m.get("crawled_at")]
    return datetime.fromisoformat(max(stamps)) if stamps else None


def crawl_due(store: VectorStore, interval_hours: float, now: datetime) -> bool:
    if interval_hours <= 0:
        return False
    previous = last_crawl(store)
    return previous is None or now - previous >= timedelta(hours=interval_hours)


async def run_once(settings: Settings, store: VectorStore, llm: OllamaClient, conversation_log: ConversationLog) -> None:
    purged = await run_in_threadpool(conversation_log.purge, settings.log_retention_days)
    if purged:
        log.info("Purged %d conversation(s) older than %d days", purged, settings.log_retention_days)

    if store.count(DOCUMENTS) == 0 and any(settings.pdf_path.rglob("*.pdf")) and INGEST_LOCK.acquire(blocking=False):
        try:
            results = await run_in_threadpool(sync_folder, settings.pdf_path, store, llm, settings)
            log.info("PDF index was empty: %d document(s) indexed", sum(r.chunks > 0 for r in results))
        finally:
            INGEST_LOCK.release()

    if await run_in_threadpool(crawl_due, store, settings.crawl_interval_hours, datetime.now(timezone.utc)):
        if CRAWL_LOCK.acquire(blocking=False):  # skip if the admin is crawling right now
            try:
                result = await run_in_threadpool(index_site, settings.site_url, store, llm, settings)
                log.info("Scheduled crawl: %d pages, %d changed, %d removed, %d errors",
                         result.pages, result.added, result.removed, len(result.errors))
            finally:
                CRAWL_LOCK.release()


async def maintenance_loop(settings: Settings, store: VectorStore, llm: OllamaClient,
                           conversation_log: ConversationLog) -> None:
    if settings.embedder == "python":
        try:  # load (the first time: download) the embedding model now, not during a visitor's question
            await run_in_threadpool(llm.embed, ["warm-up"])
        except Exception:
            log.exception("Could not load the Python embedding model (EMBED_MODEL=%s)", settings.embed_model)
    while True:
        try:
            await run_once(settings, store, llm, conversation_log)
        except Exception:  # never let upkeep take the API down
            log.exception("Maintenance run failed")
        await asyncio.sleep(CHECK_EVERY_SECONDS)
