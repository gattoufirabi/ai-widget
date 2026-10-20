# Website assistant API

FastAPI backend. In production only the Next.js apps call it (they proxy `/api/*`); it's never exposed publicly.

## Run

From the project root:

```bash
.venv\Scripts\python backend\scripts\make_sample_pdfs.py   # fictional test PDFs → data/pdfs/samples/
.venv\Scripts\python backend\scripts\ingest.py             # sync data/pdfs/ into the vector DB
.venv\Scripts\python backend\scripts\crawl.py              # crawl SITE_URL into the vector DB (saves the site's PDF links)
.venv\Scripts\python backend\scripts\download_site_pdfs.py # download those PDFs into data/pdfs/<host>/ (then ingest.py)
.venv\Scripts\python backend\scripts\ask.py                # chat in the terminal (no server needed)
.venv\Scripts\python backend\scripts\eval_rag.py           # score against eval/questions.json
.venv\Scripts\python backend\scripts\set_admin_password.py # admin panel password (hash + SECRET_KEY into .env; --print to only print)
.venv\Scripts\python backend\scripts\backup.py             # tar.gz of PDFs, vector DB, settings, conversation log
.venv\Scripts\python backend\scripts\load_test.py http://localhost:3001/api/chat --users 5
```

Server (from the project root): `.venv\Scripts\uvicorn app.main:app --app-dir backend --reload --port 8000`

**While the API is running, change knowledge through the admin panel** (upload, re-index, Crawl now), which runs in-process. ChromaDB caches its index per process, so `ingest.py`/`crawl.py` run alongside the server leave the server with a stale view. Restart the backend after using them.
Tests (from `backend/`): `..\.venv\Scripts\python -m pytest -q` (no Ollama needed; uses fakes)

## `GET /health`

```json
{"status": "ok", "ollama": "0.40.4", "chat_model": "qwen3:8b", "embed_model": "bge-m3", "embeddings": "ollama:bge-m3", "document_chunks": 5}
```
`status` is `"degraded"` and `ollama` is `null` when Ollama is unreachable. Without Ollama (`OLLAMA_BASE_URL` empty): `"ollama": "not used"`, `"chat_model": null`, `"embeddings": "api:<host>:<model>"`.

## `GET /config`

Public branding for the widget: `{"assistant_name", "greeting": {"en","fr","ar"}, "color", "contact_url"}`. The manager's extra instructions are never included.

## Admin API (`/admin/*`, used by admin-ui)

`POST /admin/login {username, password}` sets a signed, HttpOnly `assistant_admin` cookie (`SESSION_HOURS`). Every other route returns 401 without it, and 503 while `ADMIN_PASSWORD_HASH` is empty or `SECRET_KEY` is still `change-me`. Servers (the WordPress plugin) send `Authorization: Bearer <ADMIN_API_TOKEN>` instead: token access is on only when the token has 32+ characters, and is compared in constant time.

| Route | |
|---|---|
| `POST /admin/logout`, `GET /admin/me` | Session. |
| `GET /admin/documents` | Indexed PDFs plus unreadable ones on disk (`indexed: false`). |
| `POST /admin/documents` (multipart `file`) | Upload + index one PDF (≤ `MAX_UPLOAD_MB`). The name is sanitized, and the same name replaces the file. |
| `DELETE /admin/documents/{filename}` | Delete the file and its passages. |
| `GET /admin/documents/{filename}/text` | Extracted text per page (what the assistant reads). |
| `POST /admin/documents/reindex` | Sync the PDF folder. |
| `GET /admin/site`, `POST /admin/site/crawl` | Crawled entries; crawl now (409 if one is running). |
| `GET/PUT /admin/settings` | Assistant settings (`AssistantSettings` in `app/assistant_settings.py`), incl. `chat_model`. A PUT whose model can't work (no key, no model name, no base URL) gets a 400. |
| `POST /admin/settings/draft-rules {organization_name}` | Draft business rules with the saved chat model from a sample of everything indexed (each website entry and PDF gets a share of ~10k chars, home page first): `{rules, model, pages, documents, latency_ms, usage}`. **Nothing is saved**: the admin panel shows the draft to review, then replace or add to the rules. Website/PDF text is fenced as untrusted data, and draft lines with URLs or override attempts are dropped (`app/rule_drafts.py`). 400 when nothing is indexed, 502 when the model fails. |
| `GET /admin/models` | Model picker data: current choice, installed local Ollama models (minus the embedding model), and where each API key comes from (`admin` / `env` / `null`, never the key). |
| `PUT /admin/models/keys/{anthropic\|openai\|openai_compatible} {api_key}` | Save a key (write-only), or `""` to remove the admin panel's key (a `.env` key then applies again). |
| `POST /admin/models/test {provider, model, base_url}` | One short question to that model with the saved key: `{ok, model, reply, latency_ms, usage}` or `{ok: false, error}`. |
| `GET /admin/conversations?q=&unanswered=&limit=&offset=` | Anonymous log, newest first (each row includes `model`, `prompt_tokens`, `completion_tokens`). |
| `GET /admin/stats?days=30` | Totals, per-day counts, `per_model` usage (`model`, `questions`, `prompt_tokens`, `completion_tokens` over the period; `model: null` = rows logged before models were recorded), recent unanswered, index sizes. |

**Rate limits** (per client IP = first `X-Forwarded-For`, set by Nginx): `POST /chat` 12/min and 300/day, `POST /admin/login` 10 per 15 min → `429` with `Retry-After`. The widget shows a "please wait" message.

**Background upkeep** (`app/maintenance.py`, hourly): purge log rows older than `LOG_RETENTION_DAYS`; re-crawl the website when the last crawl is older than `CRAWL_INTERVAL_HOURS`. It shares the crawl lock with "Crawl now". Disabled in tests via `ASSISTANT_DISABLE_MAINTENANCE=1`.

**Fallback context:** when no website page matches a question, the home page summary is added as a background source, so the model knows what the organization does instead of guessing.

**One install per client website.** The prompt (`app/rag/prompts.py`) is the same for every client; its client-specific parts come from the admin settings (`organization_name`, `business_rules` — one rule per line, same weight as the core rules — and `extra_instructions`) and from `.env` `SITE_PRESET` (`general` | `finance`: investment-advice rules, the EN→FR fund glossary for keyword search, fund-report PDF titles). `GET /config` (public) adds `organization_name` and the per-language `suggestions` (example questions) for the widget, never the rules.

**Chat model** (`app/chat_models.py`, Settings > AI model): `local` (Ollama, default; `model: ""` = `CHAT_MODEL`), `anthropic` (official SDK, effort `low`, server-side refusal fallback on Opus/Sonnet 5.5), `openai`, or `openai_compatible` (any Chat Completions API at `base_url`, e.g. OVHcloud AI Endpoints). Embeddings don't depend on this choice (Ollama's bge-m3, or the embeddings API when there is no Ollama), so switching never needs a re-index. Without Ollama, `local` is refused (400) and `GET /admin/models` returns `local_available: false`. Keys: admin panel (`data/provider-keys.json`, git-ignored) first, then `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `OPENAI_COMPATIBLE_API_KEY`. A saved choice whose key disappears falls back to the local model (without Ollama, answers then fail with the reason in the server log). With an API model, the question and the retrieved passages go to that provider. Score a model before switching: `eval_rag.py --model saved` or `--model provider:model [--base-url URL]`.

**Conversation log** (`data/conversations.sqlite3`): question, answer, sources, citations, status (`ok`/`error`/`aborted`), timings, language, page URL **without query string**, a random per-tab session id, the chat model that answered (`model`, its label: `local:qwen3:8b`, `anthropic:claude-haiku-5-5`, `openai:…`, `<host>:<model>`) and its token usage (`prompt_tokens`, `completion_tokens`; null when the model reported none, e.g. failed or interrupted answers). No IP addresses. Older databases get the model/token columns added in place on startup (old rows stay null). "Unanswered" = finished without citing any source, or failed.

## `POST /chat`

Request (`application/json`):

| field | type | notes |
|---|---|---|
| `message` | string, required | Trimmed; empty → 422. Truncated to `MAX_MESSAGE_CHARS` (2000). |
| `history` | `[{role: "user"\|"assistant", content}]` | Previous turns, oldest first. Only the last `MAX_HISTORY_TURNS` (6) turns are used. The client keeps the history; the server is stateless. |
| `page_url` | string, optional | The page the visitor is on; given to the model as context. |
| `lang` | string, optional | UI language hint (`fr`, `ar`, `en`). The model replies in the language of the message. |

Response: `text/event-stream`. Every event is `event: <name>\ndata: <json>\n\n`. Events always come in this order:

1. **`sources`**, once, before any text. Each source is a PDF excerpt (`kind: "document"`) or a website page/section (`kind: "page"`), sorted by relevance:
   ```json
   {"sources": [
     {"id": 1, "kind": "document", "title": "Acme Services Guide (SAMPLE)", "score": 0.597, "snippet": "Services and plans…",
      "filename": "samples/acme_services_guide.pdf", "page": 2},
     {"id": 2, "kind": "page", "title": "Acme | Consulting, training and support", "score": 0.571, "snippet": "Pricing…",
      "url": "https://www.example.com/#pricing", "section": "Technical Support Plans"}
   ]}
   ```
   `id` is the number the answer uses in `[n]` citations. An empty list means nothing relevant was found; the answer will then say it doesn't know (or decline off-topic questions).
2. **`token`**, many times: `{"text": "Le plan"}`. Append these in order to build the answer (Markdown, with `[n]` citations). The model is told never to write URLs itself.
3. **`links`**, once, after the last token: link buttons to show under the answer: the website pages the answer **cited** (max `MAX_LINKS`, 3), so every URL is a real crawled page. Often empty.
   ```json
   {"links": [{"source_id": 2, "title": "Technical Support Plans", "page_title": "Acme | …",
               "url": "https://www.example.com/#pricing"}]}
   ```
   `title` is the section heading (or page title). The UI may hide a link to the page the visitor is already on.
4. **`done`**, once, at the end:
   ```json
   {"grounded": true, "cited": [1], "usage": {"prompt_tokens": 733, "completion_tokens": 49},
    "first_token_ms": 350, "latency_ms": 1790}
   ```
   `cited` lists only source ids that exist. Render those `[n]` as source chips (documents) or link to the page (pages), and **strip any other `[n]`** from the text: the model occasionally invents a number. `grounded` is true when at least one valid source is cited.

**Token limits** (admin Settings > Usage limits: per visitor per day, whole site per day and per month; `app/usage_limits.py`): once one is reached, `/chat` calls no model and streams the admin's message as the answer (`sources` empty, one `token`, `links` empty), and `done` carries `"limited": "visitor_day" | "platform_day" | "platform_month"`. The exchange is logged with status `limited`. `GET /admin/stats` returns `limits`: today's and this month's tokens with their limits.

**`error`** replaces `links` + `done` if something fails: `{"message": "The assistant is temporarily unavailable. Please try again later."}`. Details are only in the server log.

## Ingestion rules
- A document's id is its path relative to `PDF_DIR` (e.g. `samples/guide.pdf`). Chunks never span pages, so every citation points to one page.
- Re-ingesting is idempotent. A PDF is re-indexed only if its content hash or the **pipeline signature** changes (`PIPELINE_VERSION` in `app/rag/ingest_pdf.py`, chunk sizes, embedding model). Bump `PIPELINE_VERSION` whenever extraction or chunking logic changes.
- PDFs deleted from the folder are removed from the index on the next sync.
- **OCR:** pages with no text layer (< 20 chars) that contain an image are read with Tesseract through PyMuPDF (`OCR_TESSDATA_DIR` = folder with `fra`/`eng` `.traineddata`, `OCR_LANGUAGES=fra+eng`, `OCR_DPI=300`, ~1.3 s/page). OCR'd passages are marked `ocr: true`. OCR text keeps Tesseract's reading order (coordinate sorting reversed words on rotated scans). Without language data OCR is off, and the pages are reported as without text. Enabling OCR changes the pipeline signature, so scans are re-read.
- Dev setup: Tesseract via `winget install UB-Mannheim.TesseractOCR` (ships English only), plus `fra.traineddata` from github.com/tesseract-ocr/tessdata (4.1.0) in `data/tessdata/` (git-ignored). Docker: Debian's `tesseract-ocr-fra`/`-eng` packages.
- **Titles** come from the file name ("acme_croissance_fcp_efd311224.pdf" → "ACME CROISSANCE FCP – états financiers définitifs au 31/12/2024"). Embedded PDF titles are often stale or copied ("Reporting FCP CEA Mars" on five different fund reports, "ACME EPARGNANT FCP" on ACME CROISSANCE's file), which would make the model attribute figures to the wrong fund. They're only used when the file name is cryptic (`scan0042.pdf`).

## Retrieval rules (`app/rag/retriever.py`)
- Search PDFs (`TOP_K`) and website pages (`TOP_K_PAGES`) separately, then keep hits ≥ `MIN_SIMILARITY`.
- **Hybrid PDF search** (`app/rag/lexical.py`): vector ranking and BM25 keyword ranking (in-memory, accent-folded, FR/EN stopwords, titles included, rebuilt when passages change) over `RETRIEVAL_POOL` candidates each, **interleaved** into `TOP_K`. A strong keyword match is always kept, even when vectors rank it beyond the pool ("valeur liquidative … publiée le lundi" among dozens of fund statements). English fund terms in the question are expanded with French equivalents for the keyword side (custodian → dépositaire, NAV → valeur liquidative…). Every hit keeps its true cosine similarity, so thresholds still apply.
- **Document noise:** a PDF passage is kept only if its document has a passage within 0.08 of the best match. Unrelated French finance passages score ~0.5 against almost anything, but the other passages of a relevant document stay (cross-language questions score lower).
- **Same URL → one source:** a page's summary, sections and chunks share a URL on hash-routed sites; up to 3 are merged into one source, so the summary never hides the section that holds the answer.
- **Language:** +0.05 for pages in the question's language (bonus only: an English contact page with French addresses must not be penalized).
- **Budget:** sources are kept in rank order until `MAX_CONTEXT_CHARS` (9,000) is spent. French is ~2.7 chars/token for qwen3, so that's ~3.3k tokens, leaving room in `NUM_CTX` (6144) for the rules, 6 turns of history and the answer. 12,000 chars measured 5.3k prompt tokens with no history at all.
- **Personal advice:** "Should I buy …?" answers must open with "I can't give personalized investment advice", then may relay the firm's dated published research (`SITE_PRESET=finance`) (eval checks the disclaimer).
- Nothing on the website matched → the home page summary is added as background.

## Website crawl rules (`app/rag/crawl_site.py`)
- Pages come from `SITE_URL/sitemap.xml` (authoritative when present); without a sitemap, internal links are followed (same site only, `www.` = bare domain, no files, max `CRAWL_MAX_PAGES`, skipping URLs matching the `CRAWL_EXCLUDE` regex, `CRAWL_DELAY_MS` between pages).
- **JavaScript sites:** with `CRAWL_RENDER_JS=true`, pages are rendered in headless Chromium (Playwright; `python -m playwright install chromium`), waiting for network idle + `CRAWL_RENDER_WAIT_MS`. Images, fonts, media and trackers (Google Analytics/Maps, Facebook) are blocked. **Hash routes** (`/#/about`, `/#!/about`) are separate pages; `#/` and `#/index` are the home page; plain anchors (`#pricing`) are not pages.
- Per page: one `page` entry (title, meta description, h1–h3 headings) plus one `section` entry per element with an `id` that has a heading and ≥ 80 chars of text. The section's link is `page#id`, or the page itself on hash-routed pages. A page without such sections is indexed as one body section.
- Stripped before reading text: `nav`, `footer`, `form`, `script`, `style`, `svg`, `iframe`, anything `aria-hidden="true"`, and carousel clones (`.cloned`, `.slick-cloned`, `.swiper-slide-duplicate`). Elements with `hidden` are **kept**: closed accordions/tabs (FAQ answers) are real content.
- **Footer kept once:** the footer is stripped from every page but stored as one site-wide section on the home page ("Site footer: contact details, addresses, legal information").
- **Boilerplate:** lines appearing on ≥ 60 % of pages (banners, repeated call-to-actions) are removed (groups with ≥ 4 pages). When most pages share one `<title>` (single-page apps), pages are named after their first distinctive headings (e.g. "Nos services – Conseil"). Both rules run **per app**: hash-routed pages are grouped by path, so a site's French app (`/#/…`) and English app (`/en/#/…`) are handled separately.
- **Languages:** retrieval nudges pages in the question's language (+0.05 similarity, FR/EN detected from the text in `app/lang.py`). The same page in two languages (`/#/about`, `/en/#/about`) gives one link button, in the visitor's language.
- The same section on several pages (e.g. Contact on `/` and `/contact`) is kept once, on the page with the fewest sections (the most specific one).
- Re-crawls only re-embed changed entries and drop pages that disappeared. If no page can be fetched (site down), the previous index is kept. Entries of a previous `SITE_URL` are dropped (one website per installation).
- Each page source carries its crawl date; the prompt asks the model to give "as of" dates for figures (fund values, indices).
- PDF links found on the site are saved to `data/site-pdf-links.txt` but **not downloaded** by the crawl. `download_site_pdfs.py` fetches them (same site only, PDFs only, ≤ `MAX_UPLOAD_MB`, skips unchanged files) into `data/pdfs/<host>/…`, keeping the site's folders.
- **TLS:** some servers send their certificate without the intermediate, so Python HTTPS clients fail ("unable to get local issuer certificate"). `EXTRA_CA_FILE` adds that public intermediate (a PEM file, e.g. in `backend/certs/`; it must chain to a trusted root). Verification stays on. The site's host should fix the chain; the setting can then be removed.
- **What the website must do for this to work:** content must be reachable by links (or a sitemap) and readable after rendering. Collapsed accordions must stay in the DOM (Radix: `forceMount`). Animated numbers need real text for assistive tech (`aria-hidden` on the animation + `sr-only` text).
- Not implemented: `robots.txt` .
