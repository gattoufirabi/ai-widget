"""Crawler tests against an in-memory fake website (httpx MockTransport): no network, no Ollama."""
import httpx

from app.rag.crawl_site import crawl, extract_entries, index_site, normalize_url
from app.rag.store import SITE_PAGES
from tests.conftest import FakeLLM

PRICING = "<h2>Support plans</h2><p>The Pro plan costs 149 EUR per month with phone support and fast replies.</p>"
CONTACT = "<h2>Contact us</h2><p>Email contact@acme.example or call us Monday to Friday from 8:30 to 17:30.</p>"


def page(title: str, body: str, description: str = "") -> str:
    return (f"<html><head><title>{title}</title><meta name='description' content='{description}'></head>"
            f"<body><nav><a href='/'>Home</a><a href='/contact'>Contact</a></nav>{body}"
            f"<footer>© Acme footer on every page with lots of repeated legal text here</footer></body></html>")


SITE = {
    "/": page("Home", f"<section id='pricing'>{PRICING}</section><section id='contact'>{CONTACT}</section>"
                      "<a href='/about'>About</a><a href='/files/brochure.pdf'>PDF</a><a href='https://other.example/x'>x</a>",
              "Acme home page"),
    "/contact": page("Contact", f"<section id='contact'>{CONTACT}</section>"),
    "/about": page("About", "<main><h1>About Acme</h1><p>Acme was founded in 2009 and employs 45 people "
                            "in consulting, training and support.</p></main>"),
}


def fake_site(pages: dict[str, str], sitemap: list[str] | None = None) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/sitemap.xml" and sitemap is not None:
            locs = "".join(f"<url><loc>http://site.test{p}</loc></url>" for p in sitemap)
            return httpx.Response(200, text=f"<urlset xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'>{locs}</urlset>",
                                  headers={"content-type": "application/xml"})
        if path in pages:
            return httpx.Response(200, text=pages[path], headers={"content-type": "text/html; charset=utf-8"})
        return httpx.Response(404, text="not found")
    return httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)


def test_normalize_url_drops_fragment_query_and_trailing_slash():
    assert normalize_url("http://site.test/contact/?x=1#form") == "http://site.test/contact"
    assert normalize_url("http://site.test") == "http://site.test/"


def test_hash_routes_are_pages_but_anchors_are_not():
    assert normalize_url("https://site.test/#/expertises/brokerage/") == "https://site.test/#/expertises/brokerage"
    assert normalize_url("https://site.test/#!/about") == "https://site.test/#!/about"
    assert normalize_url("https://site.test/#/") == "https://site.test/"  # app home
    assert normalize_url("https://site.test/#/index") == "https://site.test/"
    assert normalize_url("https://site.test/en/#/about") == "https://site.test/en/#/about"  # slash kept
    assert normalize_url("https://site.test/en/#/") == "https://site.test/en/"
    assert normalize_url("https://site.test/#pricing") == "https://site.test/"


def test_www_and_bare_domain_are_the_same_site():
    from app.rag.crawl_site import same_site
    assert same_site("https://acme.example/#/about", "https://www.acme.example/")
    assert not same_site("https://other.example/", "https://www.acme.example/")


class FakeFetcher:
    """Serves pre-rendered HTML by URL, like the browser fetcher would after running the app's JS."""

    def __init__(self, pages: dict[str, str]):
        self.pages = pages

    def fetch(self, url):
        from app.rag.crawl_site import Fetched
        if url in self.pages:
            return Fetched(url, 200, "text/html", self.pages[url])
        return Fetched(url, 404, "text/html", "")

    def close(self):
        pass


def spa_page(route_html: str) -> str:
    menu = "<header><a href='#/'>Home</a><a href='#/a'>A</a><a href='#/b'>B</a><a href='#/c'>C</a></header>"
    banner = "<div><h2>Devenir Client</h2><p>Ouvrir un compte en quelques clics, c'est rapide et 100 % sécurisé.</p></div>"
    return (f"<html><head><title>Acme Site Web Officiel</title></head><body>{menu}<main>{route_html}</main>"
            f"{banner}<footer>© footer</footer></body></html>")


def test_subfolder_app_links_resolve_against_the_loaded_url():
    """An English app at /en/#/ links to '#/about': that is /en/#/about, fetched with its slash."""
    body = "English page content long enough to be indexed as a real section of this site. " * 2
    en_home = f"<html><body><main><h2>Home EN</h2><p>{body}</p><a href='#/about'>About</a></main></body></html>"
    en_about = f"<html><body><main><h2>About EN</h2><p>{body} about</p></main></body></html>"
    fr_home = "<html><body><main><h2>Accueil</h2><a href='https://s.test/en/#/'>EN</a></main></body></html>"
    pages = {"https://s.test/": fr_home, "https://s.test/en/#/": en_home, "https://s.test/en/#/about": en_about}
    entries, n, errors, _ = crawl("https://s.test/", 10, fetcher=FakeFetcher(pages))
    assert n == 3 and not errors  # "/en" or "/en#/about" (without slash) would 404 in the fake site
    assert "https://s.test/en/#/about" in {e.url for e in entries}  # visitors get a working link


def test_two_language_apps_get_their_own_titles_and_boilerplate():
    """FR app at /#/..., EN app at /en/#/...: each app's shared <title> and banners are only ~50% of
    all pages, so they must be detected per app."""
    body = "Detailed content of this page, long enough to be indexed as a real section here. "

    def app_page(title, banner, heading, extra):
        unique = f"{heading} {title}: {body * 2}{extra}"  # real content differs from page to page
        return (f"<html><head><title>{title}</title></head><body><main><h2>{heading}</h2><p>{unique}</p>"
                f"<p>{banner}</p><a href='#/a'>a</a><a href='#/b'>b</a><a href='#/c'>c</a></main></body></html>")

    pages = {}
    for prefix, title, banner in (("", "Site Officiel", "Ouvrir un compte en quelques clics, c'est rapide et sûr."),
                                  ("en/", "Corporate Site", "Open an account in a few clicks, fast and secure.")):
        for route, heading in (("", "Home"), ("#/a", "Brokerage"), ("#/b", "Asset Management"), ("#/c", "Contact")):
            pages[f"https://s.test/{prefix}{route}"] = app_page(title, banner, heading, route)
    pages["https://s.test/"] = pages["https://s.test/"].replace("<main>", "<main><a href='https://s.test/en/'>EN</a>")
    entries, n, _, _ = crawl("https://s.test/", 20, fetcher=FakeFetcher(pages))
    assert n == 8
    names = {e.url: e.section for e in entries if e.kind == "section"}
    assert names["https://s.test/en/#/b"] == "Asset Management" and names["https://s.test/#/a"] == "Brokerage"
    text = "\n".join(e.text for e in entries)
    assert "Ouvrir un compte" not in text and "Open an account" not in text


def test_footer_contact_details_are_kept_once_on_the_home_page():
    footer = ("<footer><p>Tél : (+33) 1 23 45 67 89 · contact@acme.example</p>"
              "<p>12 rue de l'Exemple, 75001 Paris · Agrément AMF : GP-00-000</p></footer>")
    body = "Real page content that is long enough to count as a section of the website page. " * 2
    links = "<a href='#/a'>A</a><a href='#/b'>B</a><a href='#/c'>C</a>"
    pages = {f"https://s.test/{p}": f"<html><body><main><h2>{p or 'Home'}</h2><p>{body}</p>{links}</main>{footer}</body></html>"
             for p in ("", "#/a", "#/b", "#/c")}
    entries, n, _, _ = crawl("https://s.test/", 10, fetcher=FakeFetcher(pages))
    footers = [e for e in entries if e.site_wide]
    assert n == 4 and len(footers) == 1
    assert footers[0].url == "https://s.test/" and "AMF : GP-00-000" in footers[0].text  # survives boilerplate removal
    assert all("1 23 45 67 89" not in e.text for e in entries if not e.site_wide)


def test_spa_crawl_uses_routes_headings_and_strips_boilerplate():
    base = "https://www.spa.test/"
    body = "This page explains the service in enough detail to be a real section of content. " * 2
    pages = {
        base: spa_page("<h2>Accueil</h2><h3>Bienvenue</h3>" f"<p>{body}</p><a href='/docs/report.pdf'>PDF</a>"),
        base + "#/a": spa_page(f"<h2>Nos Expertises</h2><h3>Intermédiation Boursière</h3><p>{body} brokerage</p>"),
        base + "#/b": spa_page(f"<h2>Nos Expertises</h2><h3>Gestion d'Actifs</h3><p>{body} assets</p>"
                               "<div class='owl-item cloned'><p>DUPLICATE SLIDE</p></div>"),
        base + "#/c": spa_page(f"<h2>Contact</h2><p>{body} contact</p>"),
    }
    entries, n, errors, pdfs = crawl(base, 50, fetcher=FakeFetcher(pages))
    assert n == 4 and not errors
    assert pdfs == ["https://www.spa.test/docs/report.pdf"]
    by_url = {e.url: e for e in entries if e.kind == "page"}
    assert by_url[base + "#/a"].title == "Nos Expertises – Intermédiation Boursière"  # shared <title> replaced
    assert by_url[base + "#/b"].title == "Nos Expertises – Gestion d'Actifs"
    sections = [e for e in entries if e.kind == "section"]
    assert all(e.url == e.page_url for e in sections)  # no #anchor appended to a #/route
    assert "Acme Site Web Officiel" not in {e.section for e in sections}  # link buttons show real names
    all_text = "\n".join(e.text for e in entries)
    assert "Ouvrir un compte" not in all_text  # banner repeated on every page = boilerplate
    assert "DUPLICATE SLIDE" not in all_text  # carousel clone


def test_extract_gives_page_summary_and_anchor_sections_without_nav_or_footer():
    entries = extract_entries("http://site.test/", SITE["/"])
    by_url = {e.url: e for e in entries}
    assert by_url["http://site.test/"].kind == "page"
    assert "Acme home page" in by_url["http://site.test/"].text
    pricing = by_url["http://site.test/#pricing"]
    assert pricing.kind == "section" and pricing.section == "Support plans" and "149 EUR" in pricing.text
    assert all("footer" not in e.text and "Home" not in e.text.split() for e in entries if e.kind == "section")


def test_page_without_anchors_is_indexed_as_one_section():
    entries = extract_entries("http://site.test/about", SITE["/about"])
    assert [e.kind for e in entries] == ["page", "section"]
    assert "founded in 2009" in entries[1].text


def test_hidden_accordion_content_is_kept_but_aria_hidden_is_dropped():
    raw = page("FAQ", "<section id='faq'><h2>Questions</h2><button>How do I pay?</button>"
                      "<div hidden>Invoices are payable within 30 days by bank transfer or by card.</div>"
                      "<span aria-hidden='true'>0123456789 0123456789</span></section>")
    faq = [e for e in extract_entries("http://site.test/faq", raw) if e.kind == "section"][0]
    assert "How do I pay?" in faq.text and "30 days" in faq.text and "0123456789" not in faq.text


def test_crawl_follows_internal_links_only_when_no_sitemap():
    entries, pages, errors, _ = crawl("http://site.test", 50, fake_site(SITE))
    urls = {e.url for e in entries}
    assert pages == 3 and not errors
    assert {"http://site.test/", "http://site.test/contact", "http://site.test/about"} <= urls
    assert not any("other.example" in u or u.endswith(".pdf") for u in urls)


def test_sitemap_is_authoritative_and_404s_are_reported():
    entries, pages, errors, _ = crawl("http://site.test", 50, fake_site(SITE, sitemap=["/", "/missing"]))
    assert pages == 1  # /contact and /about are linked but not in the sitemap
    assert errors == ["http://site.test/missing: HTTP 404"]


def test_duplicate_section_is_kept_on_the_most_specific_page():
    entries, _, _, _ = crawl("http://site.test", 50, fake_site(SITE))
    contact_sections = [e.url for e in entries if e.kind == "section" and e.section == "Contact us"]
    assert contact_sections == ["http://site.test/contact#contact"]


def test_index_site_only_reembeds_changes_and_removes_deleted_pages(settings, store):
    llm = FakeLLM()
    first = index_site("http://site.test", store, llm, settings, fake_site(SITE))
    assert first.added == first.entries > 0 and first.unchanged == 0

    again = index_site("http://site.test", store, llm, settings, fake_site(SITE))
    assert again.added == 0 and again.unchanged == first.entries

    smaller = {k: v for k, v in SITE.items() if k != "/about"}
    third = index_site("http://site.test", store, llm, settings, fake_site(smaller))
    assert third.removed > 0
    urls = {m["url"] for m in store.collection(SITE_PAGES).get(include=["metadatas"])["metadatas"]}
    assert not any(u.startswith("http://site.test/about") for u in urls)


def test_unreachable_site_keeps_previous_index(settings, store):
    index_site("http://site.test", store, FakeLLM(), settings, fake_site(SITE))
    before = store.collection(SITE_PAGES).count()
    result = index_site("http://site.test", store, FakeLLM(), settings, fake_site({}))
    assert result.pages == 0 and result.errors
    assert store.collection(SITE_PAGES).count() == before


def test_wordpress_sitemaps_from_robots_txt_and_index():
    """Yoast-style site: robots.txt declares /sitemap_index.xml, /sitemap.xml redirects to it, and the index
    lists one sitemap per content type."""
    from app.rag.crawl_site import HttpFetcher, sitemap_urls
    urlset = "<urlset xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'>{}</urlset>"
    files = {
        "/robots.txt": "User-agent: *\nDisallow:\n\nSitemap: http://site.test/sitemap_index.xml\nSitemap: https://other.example/s.xml\n",
        "/sitemap_index.xml": "<?xml version='1.0'?><?xml-stylesheet type='text/xsl' href='/main-sitemap.xsl'?>"
                              "<sitemapindex xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'>"
                              "<sitemap><loc>http://site.test/page-sitemap.xml</loc></sitemap>"
                              "<sitemap><loc>http://site.test/post-sitemap.xml</loc></sitemap></sitemapindex>",
        "/page-sitemap.xml": urlset.format("<url><loc>http://site.test/</loc></url><url><loc>http://site.test/contact/</loc>"
                                           "<image:image xmlns:image='http://www.google.com/schemas/sitemap-image/1.1'>"
                                           "<image:loc>http://site.test/wp-content/uploads/team.jpg</image:loc></image:image></url>"),
        "/post-sitemap.xml": urlset.format("<url><loc>http://site.test/blog/hello/</loc></url>"),
    }
    requested = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(request.url.path)
        if request.url.path == "/sitemap.xml":
            return httpx.Response(301, headers={"location": "http://site.test/sitemap_index.xml"})
        if request.url.path in files:
            return httpx.Response(200, text=files[request.url.path], headers={"content-type": "application/xml"})
        return httpx.Response(404, text="not found", headers={"content-type": "text/html"})

    fetcher = HttpFetcher(httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True))
    assert sitemap_urls(fetcher, "http://site.test/") == [
        "http://site.test/", "http://site.test/contact", "http://site.test/blog/hello"]
    assert requested.count("/page-sitemap.xml") == 1  # the index is parsed once, though also redirected to


def test_crawler_sends_headers_firewalls_accept():
    """Some CDNs answer 403 to an HTTP library's bare "Accept: */*" (seen on Hostinger)."""
    from app.rag.crawl_site import USER_AGENT, HttpFetcher
    fetcher = HttpFetcher()
    try:
        headers = fetcher.client.headers
        assert headers["user-agent"] == USER_AGENT and headers["accept"].startswith("text/html")
        assert headers["accept-language"]
    finally:
        fetcher.close()
