"""Crawl the website into the `site_pages` collection, so the assistant can link visitors to pages.

Each page gives one "page" entry (title + description + headings: what the page is about) and one
"section" entry per element with an `id` (e.g. /#pricing), since many sites put several topics on
one page. Only changed entries are re-embedded on a re-crawl.

JavaScript sites (e.g. Angular/React apps whose server only sends an empty shell) are rendered in
headless Chromium when CRAWL_RENDER_JS=true. Hash routes (`/#/about`) are treated as separate pages.
"""
import hashlib
import logging
import re
import ssl
import threading
import time
from collections import Counter, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Protocol
from urllib.parse import urldefrag, urljoin, urlparse

import httpx
from lxml import etree, html

from app.config import Settings, tls_verify
from app.rag.chunking import chunk_text
from app.rag.ingest_pdf import Embedder
from app.rag.pdf import clean_text
from app.rag.store import SITE_PAGES, VectorStore

log = logging.getLogger(__name__)

USER_AGENT = "Website-Assistant-Crawler/1.0"
# Sent with every request. Some CDNs and firewalls (e.g. Hostinger's) answer 403 to the bare headers of an
# HTTP library ("Accept: */*" and nothing else) while a browser-like Accept passes.
REQUEST_HEADERS = {"User-Agent": USER_AGENT,
                   "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                   "Accept-Language": "*"}
# Where sites usually publish their sitemap, after the ones robots.txt declares: the convention, the Yoast/Rank
# Math index (WordPress) and WordPress's own.
SITEMAP_PATHS = ["/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml"]
MAX_SITEMAPS = 50  # a WordPress index lists one sitemap per post type, taxonomy and author, sometimes split
# One crawl at a time (admin "Crawl now" and the scheduled crawl share it).
CRAWL_LOCK = threading.Lock()
# Removed before reading text: repeated on every page or not content.
# Buttons are kept: accordion triggers hold the FAQ questions.
NOISE_TAGS = ["script", "style", "noscript", "svg", "template", "iframe", "nav", "footer", "form"]
BLOCK_TAGS = {
    "p", "div", "section", "article", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6",
    "br", "tr", "td", "th", "dt", "dd", "blockquote", "header", "main", "aside", "figcaption",
}
# Carousel/slider copies of the same slides (Owl, Slick, Swiper): pure duplicates.
CLONE_XPATH = ("//*[contains(concat(' ', normalize-space(@class), ' '), ' cloned ')"
               " or contains(@class, 'slick-cloned') or contains(@class, 'swiper-slide-duplicate')]")
MIN_SECTION_CHARS = 80
SKIP_EXTENSIONS = (".pdf", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".zip", ".mp4", ".css", ".js", ".xml")
# A line found on at least this share of pages is site boilerplate (menus, banners, call-to-actions).
BOILERPLATE_RATIO = 0.6
MIN_PAGES_FOR_BOILERPLATE = 4


@dataclass
class PageEntry:
    url: str  # what the visitor is sent to; includes #anchor for sections
    page_url: str
    kind: str  # "page" | "section"
    title: str  # page title
    section: str  # section heading ("" for page entries)
    text: str
    headings: list[str] = field(default_factory=list)  # page entries: h1-h3 in order
    site_wide: bool = False  # the site footer: same on every page, kept once (often contact + legal info)

    @property
    def id(self) -> str:
        return hashlib.sha1(f"{self.url}|{self.text[:64]}".encode()).hexdigest()[:24]

    @property
    def content_hash(self) -> str:
        return hashlib.sha1(f"{self.title}|{self.section}|{self.text}".encode()).hexdigest()


@dataclass
class CrawlResult:
    pages: int
    entries: int
    added: int
    unchanged: int
    removed: int
    errors: list[str]
    documents: list[str] = field(default_factory=list)  # PDF links seen on the site (not downloaded)


# --- fetching -----------------------------------------------------------------

@dataclass
class Fetched:
    url: str  # final URL after redirects
    status: int
    content_type: str
    text: str


class Fetcher(Protocol):
    def fetch(self, url: str) -> Fetched: ...
    def close(self) -> None: ...


class HttpFetcher:
    """Plain HTTP: for sites whose server returns the content (most CMS, static and SSR sites)."""

    def __init__(self, client: httpx.Client | None = None, verify: ssl.SSLContext | bool = True):
        self.own = client is None
        self.client = client or httpx.Client(timeout=30, follow_redirects=True, verify=verify,
                                              headers=REQUEST_HEADERS)

    def fetch(self, url: str) -> Fetched:
        resp = self.client.get(url)
        return Fetched(str(resp.url), resp.status_code, resp.headers.get("content-type", ""), resp.text)

    def close(self) -> None:
        if self.own:
            self.client.close()


class RenderFetcher:
    """Headless Chromium (Playwright) for JavaScript apps. Images, fonts, media and third-party
    trackers are blocked: faster, and the crawler never pings analytics on the visitor's behalf."""

    BLOCKED_TYPES = {"image", "font", "media"}

    def __init__(self, wait_ms: int = 1500):
        from playwright.sync_api import sync_playwright  # optional dependency, only for JS sites

        self.wait_ms = wait_ms
        self._pw = sync_playwright().start()
        self._browser = self._pw.chromium.launch(headless=True)
        self._context = self._browser.new_context(user_agent=f"{USER_AGENT} (rendering)")
        self._context.route("**/*", self._filter)
        self._page = self._context.new_page()

    def _filter(self, route) -> None:
        request = route.request
        host = urlparse(request.url).netloc
        if request.resource_type in self.BLOCKED_TYPES or any(
            t in host for t in ("google-analytics", "googletagmanager", "maps.googleapis", "facebook", "doubleclick")
        ):
            route.abort()
        else:
            route.continue_()

    def fetch(self, url: str) -> Fetched:
        # Full load each time (about:blank first): hash-route changes alone wouldn't re-render reliably.
        self._page.goto("about:blank")
        resp = self._page.goto(url, wait_until="networkidle", timeout=45_000)
        self._page.wait_for_timeout(self.wait_ms)  # let the app render data it fetched
        status = resp.status if resp else 200
        content_type = (resp.headers.get("content-type", "") if resp else "") or "text/html"
        return Fetched(self._page.url, status, content_type, self._page.content())

    def close(self) -> None:
        self._context.close()
        self._browser.close()
        self._pw.stop()


# --- discovery ----------------------------------------------------------------

def _is_route_fragment(fragment: str) -> bool:
    """`#/about` or `#!/about` is a client-side route (a page), `#pricing` is an in-page anchor."""
    return fragment.startswith("/") or fragment.startswith("!/")


def normalize_url(url: str) -> str:
    url, fragment = urldefrag(url)
    parsed = urlparse(url)
    path = parsed.path or "/"
    # Hash-routed apps resolve their files relative to the path: "/en/#/about" works, "/en#/about"
    # loads the wrong app. Keep the slash there; elsewhere "/contact/" and "/contact" are the same page.
    if path != "/" and path.endswith("/") and not _is_route_fragment(fragment):
        path = path[:-1]
    route = ""
    if _is_route_fragment(fragment):
        route = fragment.rstrip("/")
        route = "" if route in ("", "!", "/index", "!/index") else route  # "#/" and "#/index" = home
    normalized = parsed._replace(path=path, query="", params="", fragment="").geturl()
    return f"{normalized}#{route}" if route else normalized


def _host(url: str) -> str:
    host = urlparse(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def same_site(url: str, root: str) -> bool:
    """www.example.com and example.com are the same site."""
    return _host(url) == _host(root)


def is_route_page(url: str) -> bool:
    return "#/" in url or "#!/" in url


def robots_sitemaps(fetcher: Fetcher, root: str) -> list[str]:
    """Sitemaps declared in robots.txt ("Sitemap: <url>" lines), on this site only."""
    try:
        resp = fetcher.fetch(urljoin(root, "/robots.txt"))
    except Exception:  # no robots.txt, timeouts...: fall back to the usual paths
        return []
    if resp.status != 200 or "html" in resp.content_type:  # SPAs answer every path with their HTML shell
        return []
    found = [line.split(":", 1)[1].strip() for line in resp.text.splitlines()
             if line.strip().lower().startswith("sitemap:")]
    return [url for url in found if url and same_site(url, root)]


def sitemap_urls(fetcher: Fetcher, root: str) -> list[str]:
    """Page URLs from the site's sitemaps: those robots.txt declares, then the usual paths; sitemap
    indexes are followed. Empty list if none."""
    urls: list[str] = []
    candidates = robots_sitemaps(fetcher, root) + [urljoin(root, path) for path in SITEMAP_PATHS]
    pending, seen = list(dict.fromkeys(candidates)), set()
    while pending and len(seen) < MAX_SITEMAPS:
        sm = pending.pop(0)
        if sm in seen:
            continue
        seen.add(sm)
        try:
            resp = fetcher.fetch(sm)
            if resp.url != sm and resp.url in seen:  # /sitemap.xml often redirects to an index already read
                continue
            seen.add(resp.url)
            if resp.status != 200:
                continue
            tree = etree.fromstring(resp.text.encode())  # SPAs answer with their HTML shell: not XML
        except (httpx.HTTPError, etree.XMLSyntaxError, ValueError):
            continue
        except Exception as exc:  # browser errors (timeouts...) must not stop the crawl
            log.info("sitemap fetch failed for %s: %s", sm, exc)
            continue
        # The entries' own <loc> only: WordPress sitemaps also list each page's images (<image:loc>)
        for loc in tree.iterfind("{*}url/{*}loc" if tree.tag.endswith("urlset") else "{*}sitemap/{*}loc"):
            target = (loc.text or "").strip()
            if not target:
                continue
            if tree.tag.endswith("sitemapindex"):
                if target not in seen:
                    pending.append(target)
            elif same_site(target, root):
                urls.append(normalize_url(target))
    return list(dict.fromkeys(urls))


def page_links(doc: html.HtmlElement, base: str, root: str) -> tuple[list[tuple[str, str]], list[str]]:
    """([(normalized key, URL to fetch)], PDF links) on this site.

    The URL is fetched as written: "/en/#/" and "/en" can differ for a single-page app (relative
    asset paths), even though both normalize to the same key.
    """
    pages, pdfs = [], []
    for href in doc.xpath("//a/@href"):
        absolute = urljoin(base, href.strip())
        if not absolute.startswith(("http://", "https://")) or not same_site(absolute, root):
            continue
        lowered = urlparse(absolute).path.lower()
        if lowered.endswith(".pdf"):
            pdfs.append(urldefrag(absolute)[0])
        elif not lowered.endswith(SKIP_EXTENSIONS):
            url, fragment = urldefrag(absolute)
            fetch = f"{url}#{fragment}" if _is_route_fragment(fragment) else url
            pages.append((normalize_url(absolute), fetch))
    return pages, pdfs


# --- extraction ---------------------------------------------------------------

def visible_text(el: html.HtmlElement) -> str:
    el = html.fromstring(html.tostring(el))  # work on a copy
    # `hidden` elements are kept on purpose: collapsed accordions/tabs (FAQ answers) are real content.
    # aria-hidden marks decorative duplicates (animated counters, marquee copies), so those go.
    for bad in el.xpath("|".join(f"//{t}" for t in NOISE_TAGS) + "|//*[@aria-hidden='true']|" + CLONE_XPATH):
        bad.drop_tree()
    for node in el.iter():
        if isinstance(node.tag, str) and node.tag in BLOCK_TAGS:
            node.tail = "\n" + (node.tail or "")
            if node.tag != "br":
                node.text = "\n" + (node.text or "")
    return clean_text(el.text_content())


def first_heading(el: html.HtmlElement) -> str:
    for h in el.xpath(".//h1|.//h2|.//h3"):
        text = " ".join(h.text_content().split())
        if text:
            return text
    return ""


def extract_entries(page_url: str, raw_html: str) -> list[PageEntry]:
    doc = html.fromstring(raw_html)
    title = " ".join((doc.findtext(".//title") or "").split()) or first_heading(doc) or page_url
    description = " ".join((doc.xpath("string(//meta[@name='description']/@content)") or "").split())
    body = doc.find("body") if doc.find("body") is not None else doc

    # Outermost elements with an id that look like content sections (a heading and real text).
    # xpath returns document order, so a parent is always seen before its children.
    sections: list[PageEntry] = []
    taken: set = set()
    for el in body.xpath(".//*[@id]"):
        ancestors = list(el.iterancestors())
        if el.tag in NOISE_TAGS or any(a in taken or a.tag in NOISE_TAGS for a in ancestors):
            continue
        heading = first_heading(el)
        text = visible_text(el)
        if heading and len(text) >= MIN_SECTION_CHARS:
            taken.add(el)
            # A hash-routed page already uses the fragment for its route: link the page itself.
            url = page_url if is_route_page(page_url) else f"{page_url}#{el.get('id')}"
            sections.append(PageEntry(url, page_url, "section", title, heading, text))

    headings = list(dict.fromkeys(
        " ".join(h.text_content().split()) for h in body.xpath(".//h1|.//h2|.//h3")
        if not any(a.tag in NOISE_TAGS for a in h.iterancestors())
    ))
    headings = [h for h in headings if h]
    summary = "\n".join(filter(None, [description, *headings]))
    entries = [PageEntry(page_url, page_url, "page", title, "", summary or visible_text(body)[:1500], headings)]
    if not sections:
        # No anchors: index the page body itself so its content is still searchable.
        body_text = visible_text(body)
        if len(body_text) >= MIN_SECTION_CHARS:
            entries.append(PageEntry(page_url, page_url, "section", title, title, body_text))

    # The footer is stripped from page text (it repeats everywhere) but often holds the only copy of
    # phone numbers, addresses and legal details: keep it once as a site-wide entry.
    footers = [f for f in body.xpath(".//footer") if not any(a.tag == "footer" for a in f.iterancestors())]
    footer_text = "\n\n".join(_footer_text(f) for f in footers).strip()
    if len(footer_text) >= MIN_SECTION_CHARS:
        entries.append(PageEntry(page_url, page_url, "section", title, FOOTER_SECTION, footer_text, site_wide=True))
    return entries + sections


FOOTER_SECTION = "Site footer: contact details, addresses, legal information"


def _footer_text(footer: html.HtmlElement) -> str:
    wrapper = html.fromstring("<div></div>")
    wrapper.append(html.fromstring(html.tostring(footer)))
    for f in wrapper.xpath(".//footer"):
        f.tag = "div"  # so visible_text() doesn't drop it as noise
    return visible_text(wrapper)


def dedupe_sections(per_page: dict[str, list[PageEntry]]) -> list[PageEntry]:
    """Identical sections on several pages (e.g. Contact on / and /contact): keep the most specific page."""
    section_count = {url: sum(e.kind == "section" for e in entries) for url, entries in per_page.items()}
    best: dict[str, PageEntry] = {}
    result: list[PageEntry] = []
    for entries in per_page.values():
        for e in entries:
            if e.kind == "page":
                result.append(e)
                continue
            key = hashlib.sha1(e.text.encode()).hexdigest()
            current = best.get(key)
            if current is None:
                best[key] = e
            elif e.site_wide:  # the footer belongs to the home page (shortest URL)
                if len(e.page_url) < len(current.page_url):
                    best[key] = e
            elif section_count[e.page_url] < section_count[current.page_url]:
                best[key] = e
    return result + list(best.values())


# --- crawl + index ------------------------------------------------------------

def app_groups(per_page: dict[str, list[PageEntry]]) -> list[dict[str, list[PageEntry]]]:
    """Pages of the same single-page app share boilerplate and <title>. A site can hold several apps
    (e.g. French at "/#/...", English at "/en/#/..."), so group hash-routed pages by path;
    ordinary pages form one group."""
    app_paths = {urlparse(u).path for u in per_page if is_route_page(u)}
    if not app_paths:
        return [per_page]
    groups: dict[str, dict[str, list[PageEntry]]] = {}
    for url, entries in per_page.items():
        path = urlparse(url).path  # an app's home ("/en/") shares the path of its routes ("/en/#/about")
        key = path if path in app_paths else path + "/" if path + "/" in app_paths else ""
        groups.setdefault(key, {})[url] = entries
    return list(groups.values())


def better_titles(per_page: dict[str, list[PageEntry]]) -> None:
    for group in app_groups(per_page):
        _better_titles(group)


def _better_titles(per_page: dict[str, list[PageEntry]]) -> None:
    """Single-page apps often give every page the same <title>: name pages after their headings."""
    if len(per_page) < 2:
        return
    titles = Counter(entries[0].title for entries in per_page.values() if entries)
    # Headings on most pages ("Devenir Client" banners...) don't identify a page.
    heading_counts = Counter(h for entries in per_page.values() for h in set(entries[0].headings))
    common = {h for h, n in heading_counts.items() if n > len(per_page) / 2}
    for url, entries in per_page.items():
        if titles[entries[0].title] <= len(per_page) / 2:
            continue
        headings = [h for h in entries[0].headings if h not in common and 2 < len(h) < 80
                    and not h[0].isdigit()]  # skip key figures used as headings ("55%", "40 000 DT/An")
        if headings:
            old_title, new_title = entries[0].title, " – ".join(headings[:2])
            for e in entries:
                if e.kind == "section" and e.section == old_title:  # body sections named after the page
                    e.section = new_title
                e.title = new_title


def strip_boilerplate(per_page: dict[str, list[PageEntry]]) -> None:
    for group in app_groups(per_page):
        _strip_boilerplate(group)


def _strip_boilerplate(per_page: dict[str, list[PageEntry]]) -> None:
    """Drop lines that appear on most pages (menus, banners, call-to-actions repeated by the app)."""
    if len(per_page) < MIN_PAGES_FOR_BOILERPLATE:
        return
    counts: Counter[str] = Counter()
    for entries in per_page.values():
        counts.update({line.strip() for e in entries if not e.site_wide for line in e.text.split("\n")
                       if line.strip()})
    common = {line for line, n in counts.items() if n >= BOILERPLATE_RATIO * len(per_page)}
    for entries in per_page.values():
        for e in entries:
            if e.site_wide:
                continue
            kept = [line for line in e.text.split("\n") if line.strip() not in common]
            text = re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).strip()
            e.text = text or e.title  # a page entry always keeps something to embed
        entries[:] = [e for e in entries if e.kind == "page" or len(e.text) >= MIN_SECTION_CHARS]


def crawl(root: str, max_pages: int, client: httpx.Client | None = None, *, fetcher: Fetcher | None = None,
          exclude: str = "", delay_ms: int = 0) -> tuple[list[PageEntry], int, list[str], list[str]]:
    """Returns (entries, pages crawled, errors, PDF links seen)."""
    root = normalize_url(root)
    fetcher = fetcher or HttpFetcher(client)
    skip = re.compile(exclude) if exclude else None
    errors: list[str] = []
    pdfs: dict[str, None] = {}
    per_page: dict[str, list[PageEntry]] = {}
    try:
        from_sitemap = sitemap_urls(fetcher, root)
        queue = deque((u, u) for u in (from_sitemap or [root]))  # (normalized key, URL to fetch)
        seen = {key for key, _ in queue}
        follow_links = not from_sitemap  # sitemap is authoritative when present
        while queue and len(per_page) < max_pages:
            url, fetch_url = queue.popleft()
            if skip and skip.search(url):
                continue
            try:
                resp = fetcher.fetch(fetch_url)
            except Exception as exc:  # network or browser error on one page: keep crawling
                errors.append(f"{url}: {exc}")
                continue
            final = normalize_url(resp.url)
            # Hash-route apps keep the route in the URL; a redirect only changes the host.
            if is_route_page(url) and not is_route_page(final):
                final = url
            if same_site(final, root):  # www/non-www redirects: store links with the configured host
                final = urlparse(final)._replace(netloc=urlparse(root).netloc).geturl()
            if skip and skip.search(final):  # the app redirected to an excluded route (e.g. a login page)
                continue
            if resp.status != 200 or "text/html" not in resp.content_type:
                if resp.status != 200:
                    errors.append(f"{url}: HTTP {resp.status}")
                continue
            if final in per_page or not same_site(final, root):
                continue
            per_page[final] = extract_entries(final, resp.text)
            # Resolve links against the URL actually loaded ("/en/#/"), not the key ("/en"): for an
            # app with relative routes, "#/about" must become "/en/#/about".
            page_urls, pdf_urls = page_links(html.fromstring(resp.text), resp.url or fetch_url, root)
            pdfs.update(dict.fromkeys(pdf_urls))
            if follow_links:
                for key, fetch_link in page_urls:
                    if key not in seen and not (skip and skip.search(key)):
                        seen.add(key)
                        queue.append((key, fetch_link))
            if delay_ms:
                time.sleep(delay_ms / 1000)  # be gentle with the website
    finally:
        fetcher.close()
    better_titles(per_page)
    strip_boilerplate(per_page)
    return dedupe_sections(per_page), len(per_page), errors, list(pdfs)


def make_fetcher(settings: Settings, client: httpx.Client | None = None) -> Fetcher:
    if client is None and settings.crawl_render_js:
        return RenderFetcher(settings.crawl_render_wait_ms)
    return HttpFetcher(client, verify=tls_verify(settings))


def index_site(root: str, store: VectorStore, embedder: Embedder, settings: Settings,
               client: httpx.Client | None = None) -> CrawlResult:
    entries, pages, errors, documents = crawl(
        root, settings.crawl_max_pages, fetcher=make_fetcher(settings, client),
        exclude=settings.crawl_exclude, delay_ms=0 if client else settings.crawl_delay_ms,
    )
    site = _host(normalize_url(root))
    if documents and client is None:  # remember the PDFs the site links to (not downloaded here)
        settings.site_pdf_links_path.parent.mkdir(parents=True, exist_ok=True)
        settings.site_pdf_links_path.write_text("\n".join(documents) + "\n", encoding="utf-8")
    if pages == 0:
        # Site down or unreachable: keep the previous index rather than wiping it.
        return CrawlResult(0, 0, 0, 0, 0, errors or [f"{root}: no pages crawled"], documents)

    # Long sections are chunked; each chunk links to the same URL.
    docs: dict[str, tuple[PageEntry, str, int]] = {}
    for e in entries:
        for i, chunk in enumerate(chunk_text(e.text, settings.chunk_max_chars, settings.chunk_overlap_chars) or [e.title]):
            docs[f"{e.id}:{i}"] = (e, chunk, i)

    col = store.collection(SITE_PAGES)
    # One website per installation: entries from a previous SITE_URL (e.g. a test site) are dropped.
    other_sites = col.get(where={"site": {"$ne": site}}, include=[])["ids"]
    if other_sites:
        col.delete(ids=other_sites)
    existing = col.get(where={"site": site}, include=["metadatas"])
    existing_hash = {i: m.get("hash") for i, m in zip(existing["ids"], existing["metadatas"])}

    crawled_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    new_ids, texts, embed_inputs, metas = [], [], [], []
    for doc_id, (e, chunk, i) in docs.items():
        h = hashlib.sha1(f"{e.content_hash}|{i}|{chunk}".encode()).hexdigest()
        if existing_hash.get(doc_id) == h:
            continue
        new_ids.append(doc_id)
        texts.append(chunk)
        label = f"{e.title} > {e.section}" if e.section and e.section != e.title else e.title
        embed_inputs.append(f"{label}\n{chunk}")
        metas.append({"site": site, "url": e.url, "page_url": e.page_url, "kind": e.kind, "title": e.title,
                      "section": e.section, "hash": h, "crawled_at": crawled_at})

    embeddings = embedder.embed(embed_inputs) if embed_inputs else []
    stale = [i for i in existing_hash if i not in docs or i in new_ids]
    if stale:
        col.delete(ids=stale)
    store.add(SITE_PAGES, new_ids, texts, embeddings, metas)

    removed = len([i for i in existing_hash if i not in docs])
    return CrawlResult(pages, len(docs), len(new_ids), len(docs) - len(new_ids), removed, errors, documents)
