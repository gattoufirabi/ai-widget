"""Shared fakes: tests never need Ollama or the real data/ folder."""
import hashlib
import math
import os

os.environ["ASSISTANT_DISABLE_MAINTENANCE"] = "1"  # no background crawl/purge during tests
from pathlib import Path

import pymupdf
import pytest

from app.config import Settings
from app.rag.store import VectorStore

DIM = 64


def fake_vector(text: str) -> list[float]:
    """Deterministic bag-of-words vector: texts sharing words get high cosine similarity."""
    vec = [0.0] * DIM
    for word in text.lower().split():
        vec[int(hashlib.md5(word.strip(".,?!:;()").encode()).hexdigest(), 16) % DIM] += 1.0
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


class FakeLLM:
    def __init__(self, reply: str = "We are open from 8:30 to 17:30 [1].", fail: bool = False):
        self.reply, self.fail = reply, fail
        self.last_messages: list[dict] = []

    def embed(self, texts):
        return [fake_vector(t) for t in texts]

    async def aembed(self, texts):
        return self.embed(texts)

    async def list_models(self):
        return ["bge-m3:latest", "qwen3:8b", "qwen3:14b"]

    async def chat_stream(self, messages, stats=None, model=None):
        self.last_messages, self.last_model = messages, model
        if self.fail:
            raise RuntimeError("model crashed")
        for word in self.reply.split(" "):
            yield word + " "
        if stats is not None:
            stats.prompt_tokens, stats.completion_tokens = 100, 10


@pytest.fixture(autouse=True)
def reset_rate_limits():
    from app.ratelimit import RateLimitMiddleware
    for middleware in RateLimitMiddleware.instances:
        middleware.reset()
    from app.deps import get_visitor_usage
    get_visitor_usage().reset()  # token usage per visitor (in memory) starts at 0 in each test


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(_env_file=None, chroma_dir=tmp_path / "chroma", pdf_dir=tmp_path / "pdfs",
                    chunk_max_chars=300, chunk_overlap_chars=60, min_similarity=0.2)


@pytest.fixture
def store(settings: Settings) -> VectorStore:
    return VectorStore(settings.chroma_path)


def make_pdf(path: Path, pages: list[str], title: str = "", header: str | None = None) -> Path:
    doc = pymupdf.open()
    for n, text in enumerate(pages, start=1):
        page = doc.new_page()
        if header:
            page.insert_text((50, 30), header)
            page.insert_text((50, 820), f"Page {n} / {len(pages)}")
        page.insert_textbox(pymupdf.Rect(50, 60, 550, 800), text)
    if title:
        doc.set_metadata({"title": title})
    path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(path)
    return path
