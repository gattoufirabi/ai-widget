"""Servers without Ollama: embeddings from an API, answers only from an AI API. Fakes only (no network)."""
import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.chat_models import ChatModelChoice, ChatModels, ModelUnavailable, UnavailableChat, active_chat_model
from app.config import get_settings
from app.conversation_log import ConversationLog
from app.embeddings import ApiEmbeddings, EmbeddingsUnavailable
from app.llm import NO_LOCAL_MODEL, OllamaClient
from app.maintenance import run_once
from app.rag.store import DOCUMENTS, SITE_PAGES, VectorStore
from tests.conftest import FakeLLM, fake_vector, make_pdf
from tests.test_admin import admin, login  # noqa: F401  (fixture)

OVH = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1"


@pytest.fixture
def api_settings(settings):
    return settings.model_copy(update={"ollama_base_url": "", "embed_base_url": OVH, "embed_model": "bge-m3",
                                       "embed_provider": "api"})


def fake_api(calls: list, status: int = 200):
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        calls.append((str(request.url), request.headers.get("authorization"), body))
        if status != 200:
            return httpx.Response(status, text='{"message":"invalid key"}')
        data = [{"index": i, "embedding": fake_vector(t)} for i, t in enumerate(body["input"])]
        return httpx.Response(200, json={"object": "list", "data": list(reversed(data)), "model": body["model"]})
    return httpx.MockTransport(handler)


def test_settings_say_which_model_makes_the_vectors(settings, api_settings):
    assert settings.uses_ollama and settings.embedder_id == "ollama:bge-m3"
    assert not api_settings.uses_ollama
    assert api_settings.embedder_id == "api:oai.endpoints.kepler.ai.cloud.ovh.net:bge-m3"
    keyed = api_settings.model_copy(update={"openai_compatible_api_key": SecretStr("ovh-token")})
    assert keyed.embed_key() == "ovh-token"
    openai = api_settings.model_copy(update={"embed_base_url": "https://api.openai.com/v1", "openai_api_key": SecretStr("sk-x")})
    assert openai.embed_key() == "sk-x"


def test_api_embeddings_batch_keep_order_and_explain_errors(api_settings):
    calls = []
    api = ApiEmbeddings(api_settings.model_copy(update={"embed_api_key": SecretStr("secret")}), transport=fake_api(calls))
    texts = [f"passage {i}" for i in range(40)]
    vectors = api.embed(texts)
    assert vectors == [fake_vector(t) for t in texts]  # in input order although the API reversed them
    assert [len(c[2]["input"]) for c in calls] == [16, 16, 8]  # batches
    assert calls[0][0] == f"{OVH}/embeddings" and calls[0][1] == "Bearer secret"
    assert asyncio.run(api.aembed(["question"])) == [fake_vector("question")]

    with pytest.raises(RuntimeError, match=r"Embeddings API failed \(401\).*EMBED_API_KEY"):
        ApiEmbeddings(api_settings, transport=fake_api([], status=401)).embed(["x"])
    with pytest.raises(EmbeddingsUnavailable, match="EMBED_BASE_URL"):
        ApiEmbeddings(api_settings.model_copy(update={"embed_base_url": ""}))


def test_indexing_waits_out_a_rate_limit(api_settings, monkeypatch):
    waits, answers = [], [httpx.Response(429, headers={"retry-after": "7"}, text="slow down"),
                          httpx.Response(503, text="busy")]

    def handler(request):
        if answers:
            return answers.pop(0)
        return httpx.Response(200, json={"data": [{"index": 0, "embedding": [1.0, 0.0]}]})
    monkeypatch.setattr("app.embeddings.time.sleep", waits.append)
    assert ApiEmbeddings(api_settings, transport=httpx.MockTransport(handler)).embed(["x"]) == [[1.0, 0.0]]
    assert waits == [7.0, 10.0]  # the provider's Retry-After, then the backoff


def test_embeddings_are_made_in_python_without_ollama_or_api(settings, api_settings, monkeypatch):
    import numpy as np

    from app import embeddings

    # No Ollama: Python, even with EMBED_BASE_URL left over from an API setup (only EMBED_PROVIDER=api picks it)
    python_settings = api_settings.model_copy(update={"embed_provider": "auto"})
    mpnet = "sentence-transformers/paraphrase-multilingual-mpnet-base-v2"
    assert python_settings.embedder == "python" and python_settings.embedder_id == f"python:{mpnet}"
    assert api_settings.embedder == "api" and settings.embedder == "ollama"
    forced = settings.model_copy(update={"embed_provider": "python", "python_embed_model": "bge-m3"})
    assert forced.embedder_id == "python:bge-m3"  # Python even with Ollama available, and bge-m3 on request

    loaded = []

    class FakeModel:
        def embed(self, texts, batch_size):
            return (np.array(fake_vector(t), dtype=np.float32) for t in texts)

    def fake_load(name, cache_dir, threads):
        loaded.append((name, cache_dir))
        return FakeModel()
    monkeypatch.setattr(embeddings, "_load_model", fake_load)
    llm = OllamaClient(python_settings)
    assert isinstance(llm.api, embeddings.PythonEmbeddings)
    vectors = llm.embed(["page", "autre page"])
    assert np.allclose(vectors, [fake_vector("page"), fake_vector("autre page")], atol=1e-6)
    assert np.allclose(asyncio.run(llm.aembed(["question"])), [fake_vector("question")], atol=1e-6)
    assert loaded[0] == (mpnet, str(python_settings.models_path))  # downloaded into the data volume


def test_client_uses_the_api_and_has_no_local_chat_without_ollama(api_settings):
    calls = []
    llm = OllamaClient(api_settings)
    llm._api = ApiEmbeddings(api_settings, transport=fake_api(calls))
    assert llm.embed(["page"]) == [fake_vector("page")] and len(calls) == 1
    assert asyncio.run(llm.list_models()) == []

    async def answer():
        return [p async for p in llm.chat_stream([{"role": "user", "content": "hi"}])]
    with pytest.raises(RuntimeError, match="no self-hosted model"):
        asyncio.run(answer())


def test_index_is_emptied_when_another_model_built_it(tmp_path):
    store = VectorStore(tmp_path / "chroma")
    store.add(DOCUMENTS, ["d1"], ["text"], [fake_vector("text")], [{"filename": "a.pdf", "page": 1}])
    store.add(SITE_PAGES, ["p1"], ["page"], [fake_vector("page")], [{"url": "https://x.fr/"}])
    assert store.use_embedder("ollama:bge-m3") == []  # an index from before the check: built by Ollama
    assert store.count(DOCUMENTS) == 1 and store.collection(DOCUMENTS).metadata == {"embedder": "ollama:bge-m3"}
    assert store.use_embedder("ollama:bge-m3") == []

    assert store.use_embedder("api:api.openai.com:text-embedding-3-small") == [DOCUMENTS, SITE_PAGES]
    assert store.count(DOCUMENTS) == 0 and store.count(SITE_PAGES) == 0
    store.add(DOCUMENTS, ["d1"], ["text"], [[0.1, 0.2, 0.3]], [{"filename": "a.pdf", "page": 1}])  # another size
    reopened = VectorStore(tmp_path / "chroma")
    assert reopened.use_embedder("api:api.openai.com:text-embedding-3-small") == [] and reopened.count(DOCUMENTS) == 1


def test_no_local_model_to_fall_back_to(api_settings, tmp_path):
    from app.provider_keys import ProviderKeys
    models, keys = ChatModels(api_settings, FakeLLM()), ProviderKeys(tmp_path / "keys.json", api_settings)
    with pytest.raises(ModelUnavailable, match="no self-hosted model"):
        models.get(ChatModelChoice(), None)
    chat = active_chat_model(ChatModelChoice(provider="anthropic", model="claude-haiku-5-5"), keys, models)
    assert isinstance(chat, UnavailableChat) and "No API key" in chat.reason and NO_LOCAL_MODEL in chat.reason

    async def answer():
        return [p async for p in chat.chat_stream([])]
    with pytest.raises(RuntimeError, match="No API key"):
        asyncio.run(answer())


def test_health_is_ok_without_ollama(api_settings, store):
    from app.main import app, get_store
    app.dependency_overrides = {get_settings: lambda: api_settings, get_store: lambda: store}
    try:
        health = TestClient(app).get("/health").json()
    finally:
        app.dependency_overrides = {}
    assert health["status"] == "ok" and health["ollama"] == "not used"
    assert health["embeddings"] == "api:oai.endpoints.kepler.ai.cloud.ovh.net:bge-m3"


def test_maintenance_reindexes_pdfs_when_their_index_is_empty(settings, store, tmp_path):
    make_pdf(settings.pdf_path / "guide.pdf", ["Opening hours: 8:30 to 17:30, Monday to Friday."])
    quiet = settings.model_copy(update={"crawl_interval_hours": 0})
    asyncio.run(run_once(quiet, store, FakeLLM(), ConversationLog(tmp_path / "log.sqlite3")))
    assert store.count(DOCUMENTS) > 0


def test_batches_too_large_for_the_provider_are_split(api_settings):
    """OVHcloud refuses more than 25 texts per request (400): smaller batches go through, in order."""
    sizes = []

    def handler(request):
        texts = json.loads(request.content)["input"]
        sizes.append(len(texts))
        if len(texts) > 5:
            return httpx.Response(400, json={"message": "given batch size overflow maximal one", "info": {"max": 5}})
        return httpx.Response(200, json={"data": [{"index": i, "embedding": fake_vector(t)} for i, t in enumerate(texts)]})
    texts = [f"entry {i}" for i in range(20)]
    assert ApiEmbeddings(api_settings, transport=httpx.MockTransport(handler)).embed(texts) == [fake_vector(t) for t in texts]
    assert sizes[0] == 16 and max(s for s in sizes if s <= 5) <= 5  # 16 refused, then halves until accepted

    def bad_model(request):
        return httpx.Response(400, json={"message": "unknown model"})
    with pytest.raises(RuntimeError, match="unknown model"):  # not a size problem: reported once split to one text
        ApiEmbeddings(api_settings, transport=httpx.MockTransport(bad_model)).embed(["a", "b", "c"])


def test_failed_crawl_is_a_readable_502(admin, monkeypatch):  # noqa: F811
    from app import admin as admin_module
    http, _, _ = admin
    login(http)

    def failing_crawl(*args):
        raise RuntimeError('Embeddings API failed (400): {"message":"given batch size overflow maximal one"}')
    monkeypatch.setattr(admin_module, "index_site", failing_crawl)
    resp = http.post("/admin/site/crawl")
    assert resp.status_code == 502 and resp.json()["detail"].startswith("The crawl failed: Embeddings API failed (400)")
    assert http.post("/admin/site/crawl").status_code == 502  # the crawl lock was released
