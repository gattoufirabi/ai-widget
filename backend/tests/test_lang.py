import asyncio

from app.lang import detect_lang
from app.rag.retriever import retrieve
from app.rag.store import SITE_PAGES
from tests.conftest import FakeLLM, fake_vector


def test_detect_lang():
    assert detect_lang("Quand Acme a-t-elle été créée ?") == "fr"
    assert detect_lang("Comment ouvrir un compte chez vous ?") == "fr"
    assert detect_lang("How do I open an account?") == "en"
    assert detect_lang("كيف أفتح حسابًا؟") == "ar"
    assert detect_lang("Acme") is None  # no clue: no preference
    assert detect_lang("") is None


def test_same_page_in_two_languages_gives_one_link_in_the_visitors_language():
    from app.chat import cited_links
    from app.rag.retriever import Source
    fr = Source(id=1, kind="page", title="À propos", text="Acme a été créée en 1992 et elle est basée à Lyon.",
                similarity=0.6, url="https://s.test/#/about")
    en = Source(id=2, kind="page", title="About", text="Acme was founded in 1992 and is based in Lyon.",
                similarity=0.6, url="https://s.test/en/#/about")
    other = Source(id=3, kind="page", title="Contact", text="Contact us by phone.", similarity=0.5,
                   url="https://s.test/en/#/contact")
    assert [link["url"] for link in cited_links([en, fr, other], [1, 2, 3], 3, "fr")] == \
        ["https://s.test/#/about", "https://s.test/en/#/contact"]
    assert [link["url"] for link in cited_links([fr, en], [1, 2], 3, "en")] == ["https://s.test/en/#/about"]


def test_same_url_hits_are_merged_so_the_section_is_not_lost(settings, store):
    """Hash-routed page: the short summary and the section with the answer share one URL."""
    url = "https://s.test/#/contact"
    question = "office outside Paris Lyon address"
    store.add(SITE_PAGES, ["summary", "section"], ["Contactez-nous", "Bureaux : Paris, rue de l'Exemple ; Lyon, quai du Rhône"],
              [fake_vector(question), fake_vector(question + " x")],
              [{"url": url, "kind": "page", "title": "Contact", "section": "", "site": "s.test"},
               {"url": url, "kind": "section", "title": "Contact", "section": "Contactez-nous", "site": "s.test"}])
    settings = settings.model_copy(update={"min_similarity": 0.1})
    sources = asyncio.run(retrieve(question, store, FakeLLM(), settings))
    assert len(sources) == 1 and sources[0].url == url
    assert "Lyon" in sources[0].text and "Contactez-nous" in sources[0].text


def test_context_budget_keeps_best_sources_first(settings, store):
    question = "fund annual report"
    for i in range(6):
        store.add(SITE_PAGES, [f"p{i}"], [f"Report {i} " + "x" * 3000], [fake_vector(question + " " * i)],
                  [{"url": f"https://s.test/#/r{i}", "kind": "section", "title": "R", "section": "", "site": "s.test"}])
    settings = settings.model_copy(update={"min_similarity": 0.1, "max_context_chars": 7000, "top_k_pages": 6})
    sources = asyncio.run(retrieve(question, store, FakeLLM(), settings))
    # each 3000-char page is capped to MAX_SOURCE_CHARS (2500), so two fit in 7000 but not three
    assert len(sources) == 2 and sum(len(s.text) for s in sources) <= 7000
    assert all(len(s.text) <= 2502 for s in sources)
    assert [s.id for s in sources] == [1, 2]


def test_weak_documents_dropped_unless_their_document_has_a_strong_passage(settings, store, monkeypatch):
    from app.rag import retriever
    from app.rag.store import DOCUMENTS, Hit
    hits = [Hit("a", "AML positioning", {"filename": "LAB.pdf", "page": 1, "title": "LAB"}, 0.59),
            Hit("b", "Law 2015-26 framework", {"filename": "LAB.pdf", "page": 1, "title": "LAB"}, 0.509),
            Hit("c", "Audit report text", {"filename": "audit.pdf", "page": 17, "title": "Audit"}, 0.505)]
    monkeypatch.setattr(store, "query", lambda name, emb, k: hits if name == DOCUMENTS else [])
    monkeypatch.setattr(retriever, "_home_page", lambda *a: None)
    settings = settings.model_copy(update={"min_similarity": 0.45})
    sources = asyncio.run(retrieve("Which AML law?", store, FakeLLM(), settings))
    assert [s.text for s in sources] == ["AML positioning", "Law 2015-26 framework"]  # audit noise dropped


def test_pages_in_the_visitors_language_rank_first(settings, store):
    fr = "Ouvrir un compte titres chez Acme est simple : choisissez votre statut et envoyez vos pièces."
    en = "Opening a securities account with Acme is simple: choose your status and send your documents."
    question = "open account Acme status documents"
    for i, (url, text) in enumerate([("https://s.test/#/devenir-client", fr), ("https://s.test/en/#/devenir-client", en)]):
        store.add(SITE_PAGES, [f"p{i}"], [text], [fake_vector(question)],  # identical similarity on purpose
                  [{"url": url, "kind": "section", "title": "Account", "section": "", "site": "s.test"}])
    settings = settings.model_copy(update={"min_similarity": 0.1})
    for lang, first in (("fr", "https://s.test/#/devenir-client"), ("en", "https://s.test/en/#/devenir-client")):
        sources = asyncio.run(retrieve(question, store, FakeLLM(), settings, lang=lang))
        assert sources[0].url == first and sources[0].id == 1
        assert len(sources) == 2  # the other language is still available, just ranked lower
