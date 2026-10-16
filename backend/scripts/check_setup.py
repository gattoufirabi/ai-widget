"""Phase 0 sanity check: Ollama reachable, models present, chat + embeddings work, GPU used.

Run from the project root:
    .venv\\Scripts\\python backend\\scripts\\check_setup.py
"""
import os
import sys
import time

import httpx
from dotenv import load_dotenv

load_dotenv()
BASE = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
CHAT_MODEL = os.getenv("CHAT_MODEL", "qwen3:8b")
EMBED_MODEL = os.getenv("EMBED_MODEL", "bge-m3")


def main() -> int:
    client = httpx.Client(base_url=BASE, timeout=300)

    version = client.get("/api/version").json()["version"]
    print(f"[ok] Ollama {version} at {BASE}")

    installed = {m["name"] for m in client.get("/api/tags").json()["models"]}
    for model in (CHAT_MODEL, EMBED_MODEL):
        if not any(name == model or name.startswith(model + ":") for name in installed):
            print(f"[fail] model '{model}' not pulled (installed: {sorted(installed)})")
            return 1
    print(f"[ok] models present: {CHAT_MODEL}, {EMBED_MODEL}")

    texts = [
        "Acme opening hours",
        "Horaires d'ouverture de Acme",
        "ساعات عمل ماكسا",
        "Recipe for chocolate cake",
    ]
    t = time.perf_counter()
    vecs = client.post("/api/embed", json={"model": EMBED_MODEL, "input": texts}).json()["embeddings"]
    print(f"[ok] embeddings: {len(vecs)} x {len(vecs[0])} dims in {time.perf_counter() - t:.2f}s")

    def cos(a, b):
        dot = sum(x * y for x, y in zip(a, b))
        return dot / ((sum(x * x for x in a) ** 0.5) * (sum(y * y for y in b) ** 0.5))

    print(f"     EN~FR {cos(vecs[0], vecs[1]):.2f} | EN~AR {cos(vecs[0], vecs[2]):.2f} | "
          f"EN~unrelated {cos(vecs[0], vecs[3]):.2f}  (cross-lingual should be clearly higher)")

    t = time.perf_counter()
    resp = client.post("/api/chat", json={
        "model": CHAT_MODEL,
        "stream": False,
        "think": False,
        "messages": [
            {"role": "system", "content": "You are a concise website assistant. Answer in the user's language."},
            {"role": "user", "content": "Bonjour, en une phrase : que peux-tu faire pour moi ?"},
        ],
    }).json()
    elapsed = time.perf_counter() - t
    tokens = resp.get("eval_count", 0)
    gen_s = resp.get("eval_duration", 1) / 1e9
    print(f"[ok] chat reply in {elapsed:.1f}s ({tokens / gen_s:.0f} tok/s): {resp['message']['content'].strip()}")

    for m in client.get("/api/ps").json().get("models", []):
        size, vram = m.get("size", 0), m.get("size_vram", 0)
        pct = 100 * vram / size if size else 0
        print(f"[{'ok' if pct > 90 else 'warn'}] {m['name']}: {vram / 2**30:.1f} GiB in VRAM ({pct:.0f}% on GPU)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
