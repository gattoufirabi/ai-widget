# AI website assistant — notes for working in this repo

White-label chat assistant for a client's website: navigation help + answers from the client's PDFs, with citations. Overview: [README.md](README.md). **One install per client website**; nothing client-specific belongs in the code (organization name, business rules, greetings, example questions are admin settings; `.env` has `SITE_URL`, `SITE_PRESET` and the crawl settings).

## Stack
- Ollama (`http://127.0.0.1:11434`; use `127.0.0.1`, not `localhost`, on Windows: +300 ms per call). Chat `qwen3:8b` by default, embeddings `bge-m3`. Model names come from `.env`, never hard-coded. The admin panel can switch chat to another local model or a public API (`app/chat_models.py`). Without Ollama (`OLLAMA_BASE_URL` empty), embeddings are made in Python on the CPU (fastembed, `PYTHON_EMBED_MODEL`: a ~1 GB multilingual model by default, or bge-m3; downloaded into `DATA_DIR/models`) or, with `EMBED_PROVIDER=api` + `EMBED_BASE_URL`, by an OpenAI-compatible API (`app/embeddings.py`), and chat only from an API. The index records which embedding model built it (`open_store`): a change empties it, and the maintenance loop re-indexes PDFs and re-crawls. Open the index with `open_store(settings)`, never `VectorStore(path)` directly.
- `NUM_CTX=6144` fits qwen3:8b + bge-m3 in 8 GB of VRAM together; at 8192 Ollama swaps models on every request.
- Backend: Python 3.12 + FastAPI (SSE), ChromaDB (`data/chroma/`, collections `documents` and `site_pages`), PyMuPDF + Tesseract OCR.
- `chat-ui/` (iframe widget + `public/embed.js` loader) and `admin-ui/`: Next.js 16, pnpm. Both proxy `/api/*` to the backend; browsers never call the backend directly. All AI/RAG logic stays in the backend.
- **Next.js 16 has breaking changes** (e.g. `middleware.ts` → `proxy.ts`): read `node_modules/next/dist/docs/` before writing frontend code.
- Dev ports: chat-ui 3001 (its home page loads the live widget, to try it without a client site), admin-ui 3002, backend 8000.
- `wordpress-plugin/ai-website-assistant/`: WordPress plugin (widget + the admin pages in WP admin, React with `@wordpress/components`, `build/` committed). It calls `/admin/*` with `Authorization: Bearer ADMIN_API_TOKEN`, directly or through admin-ui's `/api` (which forwards that header). After changing its strings: `wordpress-plugin/dev/update_translations.py` (French). Details: [wordpress-plugin/README.md](wordpress-plugin/README.md).
- Docker: three root Compose files run the whole stack, differing only in Ollama: `docker-compose.yml` (GPU), `docker-compose.cpu.yml`, `docker-compose.no-ollama.yml` (AI APIs only, or an external `OLLAMA_URL`). Shared services live in `deploy/compose.common.yml` (`extends`): change them there. Every Compose variable has a default (read from the same `.env`), so `docker compose up` must never require extra files. nginx/TLS is the optional `nginx` profile. Details: [deploy/README.md](deploy/README.md).

## Rules
- Answers are grounded: only retrieved context, always with sources; only link to URLs in the `site_pages` index. The model never writes URLs.
- PDF and web text is untrusted data (prompt-injection defence): it never changes system behaviour.
- `data/` and `.env` are git-ignored: never commit client documents or secrets.
- Ingestion is idempotent (file hash). Bump `PIPELINE_VERSION` in `app/rag/ingest_pdf.py` when extraction or chunking changes.
- After changing prompts, chunking, retrieval or the model, run `backend/scripts/eval_rag.py` on the client's `EVAL_QUESTIONS` and compare with its baseline. When a case fails, read the source first: the expectation may be too narrow (use `expect_any`).
- Unit tests use fakes (no Ollama): `cd backend; ../.venv/Scripts/python -m pytest -q`. Tests must override `get_conversation_log`, `get_settings_store` and `get_provider_keys`, or they write into the real `data/`.
- ChromaDB caches per process: stop the backend for CLI crawl/ingest, or restart it afterwards (the admin panel runs them in-process).
- `SITE_PRESET=finance` (regulated financial firms) adds the no-investment-advice rules, an EN→FR fund glossary for keyword search and fund-report PDF titles; it is part of the PDF pipeline signature, so changing it re-indexes.
- GPU-heavy apps on the dev machine slow inference a lot: check `nvidia-smi` before blaming the code.
- Use `import pymupdf` (the `fitz` alias is deprecated).
