"""API keys for public AI providers. Write-only from the admin panel: keys are never sent back to the
browser, only whether one is set and where it comes from. Stored in DATA_DIR (git-ignored), like .env."""
import json
import threading
from pathlib import Path

from app.config import Settings

_lock = threading.Lock()
_ENV_FIELDS = {"anthropic": "anthropic_api_key", "openai": "openai_api_key",
               "openai_compatible": "openai_compatible_api_key"}


class ProviderKeys:
    def __init__(self, path: Path, settings: Settings):
        self.path, self.settings = path, settings

    def _load(self) -> dict[str, str]:
        if not self.path.exists():
            return {}
        return json.loads(self.path.read_text(encoding="utf-8"))

    def get(self, provider: str) -> str | None:
        """The admin panel's key, else the one from .env."""
        if key := self._load().get(provider):
            return key
        secret = getattr(self.settings, _ENV_FIELDS.get(provider, ""), None)
        return secret.get_secret_value() if secret else None

    def source(self, provider: str) -> str | None:
        """"admin" | "env" | None: where the key in use comes from (never the key itself)."""
        if self._load().get(provider):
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
