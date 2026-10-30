"""Popular AI APIs for the admin panel's model picker, so nobody has to type an address or a model name.

Each entry is an Anthropic or OpenAI API, or an OpenAI-compatible one (POST {base_url}/chat/completions).
`models` are only examples shown when the provider's own list can't be read (no key yet): the picker asks
the provider for its current models (list_models), so new models appear without a code change.
"""
import re
from urllib.parse import urlparse

import anthropic
import httpx

from app.chat_models import OPENAI_BASE_URL

CATALOG: list[dict] = [
    {"id": "anthropic", "name": "Anthropic (Claude)", "provider": "anthropic", "base_url": None,
     "key_url": "https://console.anthropic.com/settings/keys",
     "models": ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]},
    {"id": "openai", "name": "OpenAI", "provider": "openai", "base_url": None,
     "key_url": "https://platform.openai.com/api-keys", "models": ["gpt-5.4-mini", "gpt-6-luna", "gpt-6.1-sol"]},
    {"id": "gemini", "name": "Google Gemini", "provider": "openai_compatible",
     "base_url": "https://generativelanguage.googleapis.com/v1beta/openai", "key_url": "https://aistudio.google.com/apikey",
     "models": []},
    {"id": "mistral", "name": "Mistral AI", "provider": "openai_compatible", "base_url": "https://api.mistral.ai/v1",
     "key_url": "https://console.mistral.ai/api-keys", "models": ["mistral-small-latest", "mistral-medium-latest"]},
    {"id": "ovh", "name": "OVHcloud AI Endpoints", "provider": "openai_compatible",
     "base_url": "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
     "key_url": "https://www.ovhcloud.com/en/public-cloud/ai-endpoints/",
     "models": ["gpt-oss-120b", "Meta-Llama-3_3-70B-Instruct", "Qwen3.6-27B", "Mistral-Small-3.2-24B-Instruct-2506"]},
    {"id": "scaleway", "name": "Scaleway Generative APIs", "provider": "openai_compatible",
     "base_url": "https://api.scaleway.ai/v1", "key_url": "https://console.scaleway.com/iam/api-keys", "models": []},
    {"id": "deepseek", "name": "DeepSeek", "provider": "openai_compatible", "base_url": "https://api.deepseek.com/v1",
     "key_url": "https://platform.deepseek.com/api_keys", "models": ["deepseek-chat"]},
    {"id": "xai", "name": "xAI (Grok)", "provider": "openai_compatible", "base_url": "https://api.x.ai/v1",
     "key_url": "https://console.x.ai", "models": []},
    {"id": "groq", "name": "Groq", "provider": "openai_compatible", "base_url": "https://api.groq.com/openai/v1",
     "key_url": "https://console.groq.com/keys", "models": []},
    {"id": "openrouter", "name": "OpenRouter (many models)", "provider": "openai_compatible",
     "base_url": "https://openrouter.ai/api/v1", "key_url": "https://openrouter.ai/settings/keys", "models": []},
    {"id": "together", "name": "Together AI", "provider": "openai_compatible", "base_url": "https://api.together.xyz/v1",
     "key_url": "https://api.together.ai/settings/api-keys", "models": []},
    {"id": "fireworks", "name": "Fireworks AI", "provider": "openai_compatible",
     "base_url": "https://api.fireworks.ai/inference/v1", "key_url": "https://fireworks.ai/account/api-keys", "models": []},
    {"id": "deepinfra", "name": "DeepInfra", "provider": "openai_compatible",
     "base_url": "https://api.deepinfra.com/v1/openai", "key_url": "https://deepinfra.com/dash/api_keys", "models": []},
    {"id": "cerebras", "name": "Cerebras", "provider": "openai_compatible", "base_url": "https://api.cerebras.ai/v1",
     "key_url": "https://cloud.cerebras.ai", "models": []},
    {"id": "huggingface", "name": "Hugging Face Inference Providers", "provider": "openai_compatible",
     "base_url": "https://router.huggingface.co/v1", "key_url": "https://huggingface.co/settings/tokens", "models": []},
    {"id": "cohere", "name": "Cohere", "provider": "openai_compatible",
     "base_url": "https://api.cohere.ai/compatibility/v1", "key_url": "https://dashboard.cohere.com/api-keys", "models": []},
]

# Model ids that can't answer a chat (embeddings, speech, images, moderation, safety classifiers...)
_NOT_CHAT = re.compile(r"embed|tts|whisper|transcri|dall-e|image|audio|realtime|moderation|guard|rerank|"
                       r"speech|search-preview|davinci|babbage|sora|clip|^bge|[-_/]bge|e5-|gte-|minilm|nomic|"
                       r"stable-diffusion|sdxl|flux", re.IGNORECASE)


def host_of(base_url: str | None) -> str:
    return (urlparse(str(base_url)).hostname or "") if base_url else ""


def chat_model_ids(ids: list[str]) -> list[str]:
    return sorted({i for i in ids if i and not _NOT_CHAT.search(i)}, key=str.lower)


async def list_models(provider: str, base_url: str | None, api_key: str | None,
                      transport: httpx.AsyncBaseTransport | None = None) -> list[str]:
    """The chat models the provider offers to this key (its /models list). Raises on a provider error."""
    if provider == "anthropic":
        client = anthropic.AsyncAnthropic(api_key=api_key or "", timeout=20.0, max_retries=1)
        return chat_model_ids([m.id async for m in client.models.list(limit=100)])
    url = (OPENAI_BASE_URL if provider == "openai" else str(base_url or "")).rstrip("/") + "/models"
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    async with httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=10.0), transport=transport) as client:
        resp = await client.get(url, headers=headers)
    if resp.status_code != 200:
        raise RuntimeError(f"The provider answered {resp.status_code}: {resp.text[:200]}")
    body = resp.json()
    items = body.get("data", body) if isinstance(body, dict) else body  # most APIs: {"data": [...]}
    return chat_model_ids([str(m.get("id") or m.get("name") or "") for m in items if isinstance(m, dict)])
