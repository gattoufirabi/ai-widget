# admin-ui: website assistant admin panel

Next.js 16 app (from the bundui *shadcn-ui-kit-dashboard* template, trimmed to what the assistant needs) for the website manager.

| Page | What the manager can do |
|---|---|
| `/login` | Sign in (single admin account configured on the backend). |
| `/dashboard` | Questions per day, share answered from the content, response times, recently unanswered questions. |
| `/dashboard/documents` | Upload PDFs (drag and drop), see which are readable, preview the text the assistant reads, delete, re-index the folder. |
| `/dashboard/website` | See every crawled page and section, run a crawl now. |
| `/dashboard/conversations` | Search the anonymous conversation log, filter unanswered questions, see sources and timings. |
| `/dashboard/settings` | Assistant name, color, greetings (EN/FR/AR), extra instructions, contact URL, embed snippet. |

`/api/admin/*` is forwarded to the backend's `/admin/*` with the session cookie (`app/api/admin/[...path]/route.ts`). The browser never calls the backend directly. `proxy.ts` (Next.js 16's renamed middleware) sends signed-out visitors to `/login`. The backend checks the signed cookie on every API call.

## Run (dev)

```bash
pnpm install
pnpm dev --port 3002
```

First set the admin password on the backend (from the project root):

```bash
.venv\Scripts\python backend\scripts\set_admin_password.py
```

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `BACKEND_URL` | `http://127.0.0.1:8000` | FastAPI backend (internal network). |
| `CHAT_PUBLIC_URL` | guessed from the admin address (`admin.x` → `chat.x`), else `http://localhost:3001` | The chat app's public address, shown in the embed tag on the Settings page. Read at runtime. |

## Security notes
- Removed from the template: the vendor's remote `assetPrefix` (production assets were loaded from the vendor's CDN), a third-party "iframe listener" script, Google Analytics, and the demo dashboards.
- Every response sends `frame-ancestors 'none'`, `X-Frame-Options: DENY` and `noindex`.
- Serve it on an internal or IP-restricted host name in production (see `deploy/`).
