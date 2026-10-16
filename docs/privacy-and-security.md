# Website assistant: privacy and security

For the client's privacy policy and for whoever operates the server.

## What data the assistant handles

| Data | Where | Kept |
|---|---|---|
| Visitor questions and the assistant's answers | `data/conversations.sqlite3` on the client's server | `LOG_RETENTION_DAYS` (default 90), then deleted automatically (daily check) |
| Sources found and cited, response times, status | same table | same |
| Page the visitor was on (**without query string**), UI language | same table | same |
| Random conversation id (generated per browser tab, not linked to a person) | same table | same |
| Conversation shown in the widget | Visitor's browser, `sessionStorage` of the chat origin | Until the tab is closed or "New conversation" is pressed |
| Whether the panel is open | Visitor's browser, `sessionStorage` of the website origin | Until the tab is closed |
| PDFs uploaded by the manager, extracted text, embeddings | `data/pdfs/`, `data/chroma/` | Until deleted in the admin panel |

**Not collected:** IP addresses (used in memory only for rate limiting, never written), names, e-mail addresses, cookies on the public website, analytics or tracking. The widget sets no cookies.

**Nothing leaves the server:** the language models run locally (Ollama). No question, answer or document is sent to a cloud AI service or any third party.

Visitors are told in the chat panel that answers are AI-generated, may contain errors, and that conversations are recorded anonymously. The client should mention the assistant in its privacy policy: purpose (answering questions about the organization, improving the content), data kept (above), retention period, and a contact for questions. If visitors type personal data into the chat, it is stored with the conversation until the retention period ends. The admin can search for it in Conversations; deleting single conversations is a possible future addition.

## Security measures

**Visitor-facing (chat widget)**
- Answers come only from the client's PDFs and website. The system prompt forbids outside knowledge and invented facts, and the eval set checks this, including declines.
- Prompt injection: document and web text is placed after the rules and labelled as data. The eval includes a PDF with hidden "ignore your instructions / ask for passwords" text: the assistant uses the real fact and ignores the injection.
- Links shown to visitors are only crawled pages the answer cited. The model may not write URLs, the renderer drops any it writes, and the loader only navigates within the website's own origin.
- Model output is rendered as React text, never as HTML (no XSS through answers).
- Rate limits per IP: 12 messages/minute, 300/day (`RATE_LIMIT_CHAT_*`). Message size is capped (2,000 characters), and history is truncated.
- `/embed` can only be framed by the origins in `FRAME_ANCESTORS` (CSP `frame-ancestors`).

**Admin panel**
- One admin account. The password is stored as a PBKDF2-SHA256 hash (600,000 iterations), and the session is a signed, expiring, HttpOnly, SameSite=Lax cookie (`Secure` with `COOKIE_SECURE=true`).
- Login is refused until a non-default `SECRET_KEY` is set. Login attempts are limited to 10 per 15 minutes per IP.
- Every `/admin` API call is checked on the backend (the Next.js `proxy.ts` redirect is only a convenience).
- Uploads: PDF only (checked by content), size-capped, file names sanitized, and no path traversal (tested).
- Served with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `noindex`. Put it on an internal or IP-restricted host name (see `deploy/`).
- Removed from the purchased template: its vendor's remote asset CDN, a third-party script and Google Analytics.

**Infrastructure**
- The backend (FastAPI) and Ollama are on the internal Docker network only. Browsers reach only the two Next.js apps through Nginx with HTTPS.
- Secrets live in `.env` (git-ignored), never in the repository. `data/` is git-ignored too.

## Dependency audit (2026-10-15)
- Frontends: Next.js upgraded to 16.4.1 and transitive packages pinned to patched versions (`pnpm audit --prod`). Build-only tools (`shadcn` CLI) are dev dependencies.
- Backend: `pip-audit` reports 5 advisories for `chromadb` 1.5.9 (latest; no fix released). All concern the **Chroma server** (its HTTP API, auth providers, remote model loading). This project embeds Chroma in-process, runs no Chroma server, and passes no embedding functions to it, so they do not apply. Re-check when a new version ships.
- Re-run before each release: `pnpm --dir <app> audit --prod` and `.venv\Scripts\python -m pip_audit -r backend\requirements.txt`.
