"""API keys for public AI providers. Write-only from the admin panel: keys are never sent back to the
browser, only whether one is set and where it comes from. Stored in DATA_DIR (git-ignored), like .env.

OpenAI-compatible APIs get one key per address ("openai_compatible:api.mistral.ai"), so switching from one
provider to another never sends a key to the wrong company. Older installs saved a single "openai_compatible"
key: it, then OPENAI_COMPATIBLE_API_KEY from .env, still apply to an address without its own key.
"""
import json
import threading
from pathlib import Path
from urllib.parse import urlparse

from app.config import Settings

_lock = threading.Lock()
_ENV_FIELDS = {"anthropic": "anthropic_api_key", "openai": "openai_api_key",
               "openai_compatible": "openai_compatible_api_key"}


def key_slot(provider: str, base_url=None) -> str:
    """Where a provider's key is stored: "anthropic", "openai", or "openai_compatible:<host>"."""
    host = (urlparse(str(base_url)).hostname or "") if base_url else ""
    return f"openai_compatible:{host}" if provider == "openai_compatible" and host else provider


class ProviderKeys:
    def __init__(self, path: Path, settings: Settings):
        self.path, self.settings = path, settings

    def _load(self) -> dict[str, str]:
        if not self.path.exists():
            return {}
        return json.loads(self.path.read_text(encoding="utf-8"))

    def get(self, provider: str) -> str | None:
        """The admin panel's key, else the one from .env. `provider` may be a key_slot()."""
        saved = self._load()
        if key := saved.get(provider):
            return key
        if provider.startswith("openai_compatible:"):  # no key for this address: the shared one, if any
            provider = "openai_compatible"
            if key := saved.get(provider):
                return key
        secret = getattr(self.settings, _ENV_FIELDS.get(provider, ""), None)
        return secret.get_secret_value() if secret else None

    def source(self, provider: str) -> str | None:
        """"admin" | "env" | None: where the key in use comes from (never the key itself)."""
        saved = self._load()
        if saved.get(provider):
            return "admin"
        if provider.startswith("openai_compatible:"):
            provider = "openai_compatible"
            if saved.get(provider):
                return "admin"
        return "env" if getattr(self.settings, _ENV_FIELDS.get(provider, ""), None) else None

    def set(self, provider: str, key: str | None) -> None:
        """Save a key, or remove the admin panel's key with None/"" (a .env key then applies again)."""
        with _lock:
            keys = self._load()
            if key:
                keys[provider] = key
            else:
                keys.pop(provider, None)
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(keys, indent=2), encoding="utf-8")
            tmp.replace(self.path)

    def for_choice(self, choice) -> str | None:
        """The key for a ChatModelChoice (its provider, and its address for a compatible API)."""
        return self.get(key_slot(choice.provider, choice.base_url))
