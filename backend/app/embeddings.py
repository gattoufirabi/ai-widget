"""Embeddings from an OpenAI-compatible API (/embeddings), for servers without Ollama.

The API's vectors replace Ollama's for everything: PDF passages, website pages and questions. The index
records which model built it (VectorStore), so switching between Ollama and an API rebuilds it.
"""
import asyncio
import time

import httpx

from app.config import Settings

BATCH_SIZE = 16  # texts per request; a provider that refuses that many gets smaller batches (TOO_LARGE)
RETRY_STATUS = {429, 500, 502, 503, 504}  # rate limit or a passing provider error
TOO_LARGE = {400, 413}  # how providers refuse an oversized batch
INDEX_ATTEMPTS = 5  # indexing waits up to ~2 min in total for a rate limit to pass
MAX_WAIT = 40.0
QUESTION_MAX_WAIT = 2.0


def _wait(resp: httpx.Response, attempt: int) -> float:
    """Seconds before retrying: the provider's Retry-After when given, else 5, 10, 20, 40 s."""
    try:
        return min(float(resp.headers.get("retry-after", "")), MAX_WAIT)
    except ValueError:
        return min(5.0 * 2 ** attempt, MAX_WAIT)


class EmbeddingsUnavailable(RuntimeError):
    """No way to make embeddings: no Ollama and no embeddings API configured."""


class ApiEmbeddings:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | httpx.AsyncBaseTransport | None = None):
        if not settings.embed_base_url.strip():
            raise EmbeddingsUnavailable(
                "No Ollama (OLLAMA_BASE_URL is empty) and no embeddings API: set EMBED_BASE_URL (and "
                "EMBED_API_KEY) in .env, e.g. https://oai.endpoints.kepler.ai.cloud.ovh.net/v1 with EMBED_MODEL=bge-m3.")
        self.model = settings.embed_model
        self.base_url = settings.embed_base_url.strip().rstrip("/") + "/"
        key = settings.embed_key()
        self.headers = {"Authorization": f"Bearer {key}"} if key else {}
        self.timeout = httpx.Timeout(120.0, connect=10.0)
        self.transport = transport  # tests: a fake API
        self._aclient: httpx.AsyncClient | None = None

    def embed(self, texts: list[str]) -> list[list[float]]:
        """Synchronous batch embedding (ingestion, crawl). Rate limits are waited out: indexing can take
        its time, it must not lose a document to a busy API."""
        vectors: list[list[float]] = []
        with httpx.Client(base_url=self.base_url, headers=self.headers, timeout=self.timeout,
                          transport=self.transport) as client:
            for i in range(0, len(texts), BATCH_SIZE):
                vectors.extend(self._embed_batch(client, texts[i:i + BATCH_SIZE]))
        return vectors

    def _embed_batch(self, client: httpx.Client, texts: list[str]) -> list[list[float]]:
        for attempt in range(INDEX_ATTEMPTS):
            resp = client.post("embeddings", json=self._payload(texts))
            if resp.status_code not in RETRY_STATUS or attempt == INDEX_ATTEMPTS - 1:
                break
            time.sleep(_wait(resp, attempt))
        if resp.status_code in TOO_LARGE and len(texts) > 1:
            # Each provider caps the batch (OVHcloud: 25 texts) or its total size: split until it fits.
            # Another 400 (wrong model name...) ends up on a single text and is reported as is.
            half = len(texts) // 2
            return self._embed_batch(client, texts[:half]) + self._embed_batch(client, texts[half:])
        return self._vectors(resp)

    async def aembed(self, texts: list[str]) -> list[list[float]]:
        """Async embedding (one question per chat request): one short retry, a visitor is waiting."""
        if self._aclient is None:
            self._aclient = httpx.AsyncClient(base_url=self.base_url, headers=self.headers, timeout=self.timeout,
                                              transport=self.transport)
        resp = await self._aclient.post("embeddings", json=self._payload(texts))
        if resp.status_code in RETRY_STATUS:
            await asyncio.sleep(min(_wait(resp, 0), QUESTION_MAX_WAIT))
            resp = await self._aclient.post("embeddings", json=self._payload(texts))
        return self._vectors(resp)

    def _payload(self, texts: list[str]) -> dict:
        return {"model": self.model, "input": texts}

    def _vectors(self, resp: httpx.Response) -> list[list[float]]:
        if resp.status_code != 200:
            hint = " (check EMBED_API_KEY)" if resp.status_code in (401, 403) else ""
            raise RuntimeError(f"Embeddings API failed ({resp.status_code}): {resp.text[:300]}{hint}")
        items = sorted(resp.json()["data"], key=lambda item: item["index"])  # order isn't guaranteed
        return [item["embedding"] for item in items]
