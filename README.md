# AI website assistant

A chat widget for a company's website that answers visitors from the company's own **website pages and PDFs**, with sources, and points them to the right page. It runs on a **self-hosted model** by default (Ollama), or on a public AI API chosen in the admin panel.

- **Grounded answers:** only from the indexed pages and documents, with `[n]` citations; "I don't know" otherwise. Link buttons only point to pages that exist on the site.
- **Website crawl:** sitemap and links, `#anchor` sections, JavaScript sites (headless Chromium), incremental re-crawl.
- **PDFs:** text extraction with OCR for scanned pages, hybrid search (vectors + keywords).
- **Widget:** one `<script>` tag, runs in an iframe; French and English (Arabic with right-to-left layout).
- **Admin panel:** documents, website index, conversation log (anonymous), usage per model, and the assistant's settings (organization name, business rules, greetings, example questions, colour, AI model).
- **One install per client website:** everything client-specific is in `.env` and the admin settings, not in the code.

## Stack
| Part | Folder | Tech |
|---|---|---|
| Backend (RAG, crawl, admin API) | `backend/` | Python 3.12, FastAPI, ChromaDB, PyMuPDF + Tesseract |
| Models | | Ollama: `qwen3:8b` (chat), `bge-m3` (embeddings); or Anthropic / OpenAI / any OpenAI-compatible API for chat, and, when there is no Ollama, a multilingual model in Python on the CPU (fastembed) or an OpenAI-compatible embeddings API |
| Chat widget | `chat-ui/` | Next.js 16, React 19, Tailwind 4 |
| Admin panel | `admin-ui/` | Next.js 16 |
| Deployment | `docker-compose*.yml`, `deploy/` | Docker Compose for the whole stack (Ollama on GPU, on CPU, or external); optional Nginx + HTTPS |

## Run everything with Docker
```bash
cp .env.example .env              # set SITE_URL, SITE_PRESET, admin password (see deploy/README.md)
docker compose up -d --build      # ollama (GPU) + backend + chat widget + admin panel
```
No GPU: `docker compose -f docker-compose.cpu.yml up -d --build`.
No Ollama at all (search embeddings in Python on the CPU, answers from an AI API): `docker compose -f docker-compose.no-ollama.yml up -d --build` (see [deploy/README.md](deploy/README.md)).
The chat widget is on http://localhost:3001 (its home page shows the live widget) and the admin panel on
http://localhost:3002. Production, HTTPS and a new client: [deploy/README.md](deploy/README.md).

## Quick start (development)
```bash
# 1. Models (https://ollama.com)
ollama pull qwen3:8b
ollama pull bge-m3

# 2. Backend
py -3.12 -m venv .venv            # Windows; python3.12 -m venv .venv elsewhere
.venv/Scripts/pip install -r backend/requirements.txt
cp .env.example .env              # set SITE_URL, SITE_PRESET, admin password
.venv/Scripts/python backend/scripts/set_admin_password.py --random
.venv/Scripts/python backend/scripts/crawl.py
.venv/Scripts/python backend/scripts/ingest.py      # PDFs in data/pdfs/
.venv/Scripts/uvicorn app.main:app --app-dir backend --port 8000

# 3. Frontends (pnpm)
pnpm --dir chat-ui install && pnpm --dir chat-ui dev --port 3001
pnpm --dir admin-ui install && pnpm --dir admin-ui dev --port 3002
```
Then open http://localhost:3001 (the widget on its own page) and the admin panel on http://localhost:3002.
To try it on a real site, add the widget's `<script>` tag to that site and its origin to `FRAME_ANCESTORS`
(chat-ui's environment, e.g. `chat-ui/.env.local`).

## Docs
- [backend/API.md](backend/API.md): API, `/chat` event stream, ingestion, retrieval and crawl rules.
- [deploy/README.md](deploy/README.md): production install, and the **New client** checklist.
- [docs/privacy-and-security.md](docs/privacy-and-security.md): what is stored, for how long, and the security measures.

## Quality
`backend/scripts/eval_rag.py` scores retrieval and answers on a client's question set (`EVAL_QUESTIONS`; template in `eval/example/questions.json`). Run it after any change to prompts, chunking, retrieval or the model. Unit tests: `cd backend && ../.venv/Scripts/python -m pytest -q` (no model needed).
