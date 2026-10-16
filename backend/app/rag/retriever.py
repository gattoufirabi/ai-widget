"""Query → relevant PDF chunks and website pages, numbered for [n] citations."""
from dataclasses import dataclass

from starlette.concurrency import run_in_threadpool

from app.config import Settings
from app.lang import detect_lang
from app.llm import OllamaClient
from app.rag.lexical import GLOSSARIES, hybrid_document_hits
from app.rag.store import SITE_PAGES, Hit, VectorStore


@dataclass
class Source:
    id: int  # 1-based number used for [n] citations in the answer
    kind: str  # "document" | "page"
    title: str
    text: str
    similarity: float
    filename: str = ""  # documents
    page: int = 0  # documents
    url: str = ""  # pages (may include #anchor)
    section: str = ""  # pages
    background: bool = False  # home page added as general context when no page matched
    crawled_at: str = ""  # pages: when the website was read (figures may have changed since)

    @property
    def label(self) -> str:
        if self.kind == "page" and self.section and self.section != self.title:
            return f"{self.title} > {self.section}"
        return self.title

    def public(self, snippet_chars: int = 240) -> dict:
        """What the frontend receives (no full chunk text)."""
        snippet = self.text if len(self.text) <= snippet_chars else self.text[:snippet_chars].rsplit(" ", 1)[0] + "…"
        common = {"id": self.id, "kind": self.kind, "title": self.title, "score": round(self.similarity, 3),
                  "snippet": snippet}
        if self.kind == "page":
            return {**common, "url": self.url, "section": self.section}
        return {**common, "filename": self.filename, "page": self.page}


def _document(hit: Hit) -> Source:
    m = hit.metadata
    return Source(id=0, kind="document", title=m.get("title", m["filename"]), text=hit.text,
                  similarity=hit.similarity, filename=m["filename"], page=int(m["page"]))


def _page(hit: Hit) -> Source:
    m = hit.metadata
    return Source(id=0, kind="page", title=m.get("title", m["url"]), text=hit.text, similarity=hit.similarity,
                  url=m["url"], section=m.get("section", ""), crawled_at=m.get("crawled_at", ""))


LANG_BONUS = 0.05
MAX_PASSAGES_PER_PAGE = 3
MAX_SOURCE_CHARS = 2_500  # per source, so several sources fit in MAX_CONTEXT_CHARS
DOC_RELATIVE_MARGIN = 0.08


async def retrieve(query: str, store: VectorStore, llm: OllamaClient, settings: Settings,
                   lang: str | None = None) -> list[Source]:
    [embedding] = await llm.aembed([query])
    doc_hits = await run_in_threadpool(hybrid_document_hits, store, query, embedding, settings.top_k,
                                       settings.retrieval_pool, GLOSSARIES[settings.site_preset])
    page_hits = await run_in_threadpool(store.query, SITE_PAGES, embedding, settings.top_k_pages)

    sources = [_document(h) for h in doc_hits] + [_page(h) for h in page_hits]
    sources = [s for s in sources if s.similarity >= settings.min_similarity]

    # Bilingual sites (FR + /en/): prefer pages in the visitor's language, so a French question gets
    # French page links. A nudge, not a filter: a page only available in the other language still counts.
    # Bonus only, no penalty: pages mix languages (an English contact page lists French addresses).
    def rank(s: Source) -> float:
        if s.kind == "page" and lang in ("fr", "en") and detect_lang(s.text) == lang:
            return s.similarity + LANG_BONUS
        return s.similarity

    # Documents far below the best match are noise (in a corpus of French finance PDFs, unrelated
    # passages still score ~0.5): drop them rather than let them distract the model. But once a
    # document has a strong passage, its other passages stay: they are usually the rest of the
    # answer (cross-language questions score lower: "Which law...?" vs a French AML notice).
    if sources:
        best = max(s.similarity for s in sources)
        strong_files = {s.filename for s in sources if s.kind == "document" and s.similarity >= best - DOC_RELATIVE_MARGIN}
        sources = [s for s in sources if s.kind == "page" or s.filename in strong_files]

    # Hits with the same URL (a page's summary and its sections, or chunks of a long section; on
    # hash-routed sites they all share the page URL) become ONE source with their texts merged:
    # one citation number per link, and no passage is lost (the summary must not hide the section
    # holding the answer).
    by_url: dict[str, Source] = {}
    merged: dict[str, int] = {}
    unique = []
    for s in sorted(sources, key=rank, reverse=True):
        if s.kind != "page":
            unique.append(s)
        elif s.url not in by_url:
            by_url[s.url], merged[s.url] = s, 1
            unique.append(s)
        elif (merged[s.url] < MAX_PASSAGES_PER_PAGE and s.text not in by_url[s.url].text
              and len(by_url[s.url].text) < MAX_SOURCE_CHARS):
            first = by_url[s.url]
            first.text = f"{first.text}\n…\n{s.text}"
            first.section = first.section or s.section
            merged[s.url] += 1

    # Context budget: NUM_CTX also holds the rules, the history and the answer. Keep sources in rank
    # order until the budget is spent (the best one always stays, trimmed if needed); this also
    # drops the long tail of weakly related passages.
    budget, kept = settings.max_context_chars, []
    for s in unique:
        # One long page (e.g. "About", 3 merged passages) must not crowd out the passage that
        # answers: cap each source, keeping its best-matching passage (merged first).
        if len(s.text) > MAX_SOURCE_CHARS:
            cut = s.text[:MAX_SOURCE_CHARS]
            space = cut.rfind(" ")
            s.text = (cut[:space] if space > MAX_SOURCE_CHARS - 200 else cut) + " …"
        if budget <= 0:
            break
        if len(s.text) > budget:
            if kept:
                continue  # a smaller lower-ranked source may still fit
            s.text = s.text[:budget]
        kept.append(s)
        budget -= len(s.text)
    unique = kept

    # Nothing on the website matched: give the model the home page summary as background, so it
    # knows what the organization does instead of guessing ("Do you sell cars?" → "No, we offer…").
    if not any(s.kind == "page" for s in unique):
        home = await run_in_threadpool(_home_page, store, settings.site_url)
        if home:
            unique.append(home)

    for n, s in enumerate(unique, start=1):
        s.id = n
    return unique


def _home_page(store: VectorStore, site_url: str) -> Source | None:
    from app.rag.crawl_site import normalize_url  # local import: crawl_site imports the ingestion stack

    res = store.collection(SITE_PAGES).get(
        where={"$and": [{"url": normalize_url(site_url)}, {"kind": "page"}]}, include=["documents", "metadatas"], limit=1
    )
    if not res["ids"]:
        return None
    meta = res["metadatas"][0]
    return Source(id=0, kind="page", title=meta.get("title", ""), text=res["documents"][0], similarity=0.0,
                  url=meta["url"], section="", background=True, crawled_at=meta.get("crawled_at", ""))
