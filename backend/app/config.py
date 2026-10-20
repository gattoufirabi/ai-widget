"""Settings loaded from the project-root .env file (see .env.example)."""
import ssl
from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

import certifi

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", extra="ignore")

    # Self-hosted models. 127.0.0.1, not localhost: on Windows "localhost" tries IPv6 first and adds
    # ~300 ms per call. Empty = no Ollama on this server: embeddings are made in Python (or come from
    # EMBED_BASE_URL), and answers from the AI API picked in the admin panel.
    ollama_base_url: str = "http://127.0.0.1:11434"
    chat_model: str = "qwen3:8b"
    embed_model: str = "bge-m3"  # on Ollama or at EMBED_BASE_URL
    # Who makes the embeddings (search vectors):
    # - "auto": Ollama if OLLAMA_BASE_URL is set, else the API at EMBED_BASE_URL if set, else Python;
    # - "ollama", "api" (EMBED_BASE_URL), or "python": the backend itself, on the CPU (fastembed, ONNX).
    # Changing the provider or the model rebuilds the index.
    embed_provider: Literal["auto", "ollama", "api", "python"] = "auto"
    # The model for Python embeddings, downloaded once into DATA_DIR/models. The default (~1 GB on disk and
    # in RAM, 50+ languages) suits small servers; "bge-m3" (BAAI/bge-m3, ~2.3 GB, ~3 GB of RAM) is the
    # same model as Ollama's and finds the right passage more often. Any fastembed text model works.
    python_embed_model: str = "sentence-transformers/paraphrase-multilingual-mpnet-base-v2"
    embed_threads: int | None = None  # Python embeddings: CPU threads (empty = all cores)
    # Embeddings API (OpenAI-compatible /embeddings), used when OLLAMA_BASE_URL is empty, e.g. OVHcloud AI
    # Endpoints https://oai.endpoints.kepler.ai.cloud.ovh.net/v1 (bge-m3, as on Ollama) or OpenAI
    # https://api.openai.com/v1 (text-embedding-3-small). Changing it rebuilds the index.
    embed_base_url: str = ""
    # Empty: OPENAI_API_KEY for api.openai.com, OPENAI_COMPATIBLE_API_KEY otherwise
    embed_api_key: SecretStr | None = None
    # Worst-case prompt ≈ 4.4k tokens (system + 5 chunks + 6 turns + answer).
    # 6144 is the most that keeps qwen3:8b AND bge-m3 loaded together in 8 GB VRAM; at 8192
    # Ollama swaps the two models on every request (+~10 s). Raise it on a bigger server GPU.
    num_ctx: int = 6144
    temperature: float = 0.2
    keep_alive: str = "30m"

    data_dir: Path = Path("./data")
    chroma_dir: Path = Path("./data/chroma")
    pdf_dir: Path = Path("./data/pdfs")

    # OCR for scanned PDF pages (no text layer). Needs Tesseract language data (<lang>.traineddata):
    # dev: data/tessdata (fra + eng); Docker: the tesseract-ocr-fra package's folder. Empty = no OCR.
    ocr_tessdata_dir: Path | None = None
    ocr_languages: str = "fra+eng"
    ocr_dpi: int = 300

    # Chunking (characters, not tokens: ~4 chars per token for FR/EN)
    chunk_max_chars: int = 1600
    chunk_overlap_chars: int = 250

    # The client's website (one site per install)
    site_url: str = "https://www.example.com/"
    # Business-specific behaviour: "general", or "finance" (regulated financial firm: no investment advice,
    # French fund vocabulary for keyword search, fund-report PDF titles). Changing it re-indexes the PDFs.
    site_preset: Literal["general", "finance"] = "general"
    crawl_max_pages: int = 200
    # JavaScript apps (the server sends an empty shell, e.g. an Angular or React site): render
    # pages in headless Chromium. Needs `python -m playwright install chromium`.
    crawl_render_js: bool = False
    crawl_render_wait_ms: int = 1500
    crawl_delay_ms: int = 300  # pause between pages, to be gentle with the website
    crawl_exclude: str = ""  # regex of URLs to skip, e.g. "/clients/login|/news/detail/"
    # Extra CA certificates (PEM) trusted for HTTPS, on top of the normal bundle. Some servers omit their
    # intermediate certificate, which browsers fetch silently but Python can't:
    # EXTRA_CA_FILE=backend/certs/<intermediate>.pem
    extra_ca_file: Path | None = None

    # Retrieval
    top_k: int = 6  # PDF chunks (hybrid: vector + keyword, fused)
    retrieval_pool: int = 25  # candidates taken from each ranking before fusion
    # Website pages/sections. Page scores are often close together (e.g. 0.53-0.56), so keep
    # enough candidates for the model to pick the right one by its title.
    top_k_pages: int = 5
    max_links: int = 3  # link buttons shown under an answer
    # Cosine similarity below this is treated as "not relevant" (bge-m3 unrelated text ≈ 0.3)
    min_similarity: float = 0.45
    # Total source text given to the model. French tokenizes at ~2.7 chars/token with qwen3, so
    # 9,000 chars ≈ 3.3k tokens; with the rules (~0.9k), 6 turns of history and the answer that stays
    # inside NUM_CTX=6144 (12,000 chars measured 5.3k prompt tokens without history: too tight).
    max_context_chars: int = 9_000

    # This client's quality test (backend/scripts/eval_rag.py), e.g. eval/<client>/questions.json
    eval_questions: Path = Path("eval/questions.json")

    # Request limits
    max_message_chars: int = 2000
    max_history_turns: int = 6

    allowed_origins: str = "http://localhost:3001,http://localhost:3002"

    # Admin panel (Phase 4)
    admin_username: str = "admin"
    admin_password_hash: str = ""  # backend/scripts/set_admin_password.py
    secret_key: str = "change-me"  # signs admin session cookies; admin login is refused until changed
    session_hours: int = 12
    cookie_secure: bool = False  # True in production (HTTPS)
    # Server-to-server admin access (WordPress plugin): `Authorization: Bearer <token>` on /admin/*.
    # At least 32 characters, or token access stays off. Generate one with
    # `python -c "import secrets; print(secrets.token_urlsafe(32))"`.
    admin_api_token: SecretStr | None = None
    max_upload_mb: int = 50

    # Public AI APIs, chosen in the admin panel (Settings > AI model). A key typed in the admin panel
    # (stored in DATA_DIR/provider-keys.json) takes precedence over these.
    anthropic_api_key: SecretStr | None = None
    openai_api_key: SecretStr | None = None
    openai_compatible_api_key: SecretStr | None = None  # e.g. an OVHcloud AI Endpoints token

    # Privacy (Phase 5)
    log_retention_days: int = 90

    # Abuse protection (Phase 5), per client IP
    rate_limit_chat_per_minute: int = 12
    rate_limit_chat_per_day: int = 300
    rate_limit_login_per_15min: int = 10

    # Scheduled website re-crawl; 0 = only manual (admin panel / crawl.py)
    crawl_interval_hours: float = 24

    @property
    def uses_ollama(self) -> bool:
        return bool(self.ollama_base_url.strip())

    @property
    def embedder(self) -> str:
        """Who makes the embeddings: "ollama", "api" or "python" (EMBED_PROVIDER, "auto" resolved)."""
        if self.embed_provider != "auto":
            return self.embed_provider
        if self.uses_ollama:
            return "ollama"
        return "api" if self.embed_base_url.strip() else "python"

    @property
    def embedder_id(self) -> str:
        """Which model makes the vectors. The index records it: vectors from another model can't be compared."""
        if self.embedder == "ollama":
            return f"ollama:{self.embed_model}"
        if self.embedder == "python":
            return f"python:{self.python_embed_model}"
        return f"api:{urlparse(self.embed_base_url).hostname or 'unset'}:{self.embed_model}"

    def embed_key(self) -> str | None:
        key = self.embed_api_key or (self.openai_api_key if "api.openai.com" in self.embed_base_url
                                     else self.openai_compatible_api_key)
        return key.get_secret_value() if key else None

    def resolve(self, path: Path) -> Path:
        """Relative paths in .env are relative to the project root, not the CWD."""
        return path if path.is_absolute() else (PROJECT_ROOT / path).resolve()

    @property
    def chroma_path(self) -> Path:
        return self.resolve(self.chroma_dir)

    @property
    def pdf_path(self) -> Path:
        return self.resolve(self.pdf_dir)

    @property
    def settings_path(self) -> Path:
        return self.resolve(self.data_dir) / "assistant_settings.json"

    @property
    def site_pdf_links_path(self) -> Path:
        """PDF links found by the last crawl (download them with download_site_pdfs.py)."""
        return self.resolve(self.data_dir) / "site-pdf-links.txt"

    @property
    def provider_keys_path(self) -> Path:
        return self.resolve(self.data_dir) / "provider-keys.json"

    @property
    def log_path(self) -> Path:
        return self.resolve(self.data_dir) / "conversations.sqlite3"

    @property
    def models_path(self) -> Path:
        """Embedding models downloaded for Python embeddings (EMBED_PROVIDER=python)."""
        return self.resolve(self.data_dir) / "models"


def tls_verify(settings: Settings) -> ssl.SSLContext | bool:
    """httpx `verify=` value: the standard CA bundle plus EXTRA_CA_FILE. Verification stays on: an
    extra intermediate still has to chain to a trusted root."""
    if not settings.extra_ca_file:
        return True
    context = ssl.create_default_context(cafile=certifi.where())
    context.load_verify_locations(cafile=str(settings.resolve(settings.extra_ca_file)))
    return context


@lru_cache
def get_settings() -> Settings:
    return Settings()
