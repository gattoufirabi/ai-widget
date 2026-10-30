# Deploying the website assistant

One install = one client website: its own server (or Compose project), `.env`, data volume (PDFs, index,
log, settings) and admin panel. Nothing is shared between clients.

The whole stack runs from **one Compose file** at the project root. Pick the one that matches how Ollama runs:

| File | Ollama | When |
|---|---|---|
| `docker-compose.yml` (default) | in the stack, on an NVIDIA GPU | production (recommended) |
| `docker-compose.cpu.yml` | in the stack, on the CPU | no GPU: trying it out, low traffic, or answers from a public AI API |
| `docker-compose.no-ollama.yml` | none (or an existing Ollama with `OLLAMA_URL`) | no GPU: embeddings in Python on the CPU (or from an API), answers from an AI API |

Search needs an embedding model (bge-m3): Ollama's, or without Ollama the backend's own (Python, on the CPU) or an embeddings API (`EMBED_PROVIDER=api`).
The three files share their services (backend, chat-ui, admin-ui, nginx) through `deploy/compose.common.yml`;
the commands below use the default file, add `-f docker-compose.cpu.yml` (or `.no-ollama.yml`) for another.

```
 Internet ──HTTPS──▶ proxy ─┬─▶ chat-ui  :3001 (chat.<domain>: embed.js, /embed, /api/chat)
 (your platform's, or the   └─▶ admin-ui :3002 (admin.<domain>, IP-restricted)
  optional nginx profile)          │  internal network only
                                   ▼
                                backend (FastAPI) ──▶ ollama (GPU: qwen3:8b + bge-m3)
                                   │
                                   └─ egress for crawling the client's website and public AI APIs
```

## 1. Server
- Linux (Ubuntu 22.04/24.04), **NVIDIA GPU ≥ 16 GB VRAM recommended** (8 GB works with `qwen3:8b` and `NUM_CTX=6144`), 32 GB RAM, 50 GB disk. Without a GPU, use `docker-compose.cpu.yml`: answers from `qwen3:8b` then take tens of seconds.
- NVIDIA driver, then Docker Engine + Compose plugin (2.24 or later) + [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html). Check: `docker run --rm --gpus all nvidia/cuda:12.6.0-base-ubuntu24.04 nvidia-smi`. On Windows, Docker Desktop with WSL 2 GPU support works too.
- DNS: `chat.<domain>` and `admin.<domain>` → the server's public IP. Firewall: open only 80 and 443.

## 2. Configuration
```bash
git clone <repo> site-assistant && cd site-assistant
cp .env.example .env
```
One `.env` holds everything: the backend reads it, and Compose reads it for its own variables (ports,
volumes, host names). Every Compose variable has a default, so `docker compose up` works with just the
backend settings. In `.env` set at least:
- The client's website: `SITE_URL`, `SITE_PRESET` (`general`, or `finance` for a regulated financial firm), and `CRAWL_RENDER_JS=true` if the site is a JavaScript app (the backend image includes headless Chromium). See "New client" below.
- `ADMIN_PASSWORD_HASH` and `SECRET_KEY`: generate them on any machine with the repo and paste the two lines:
  ```bash
  python backend/scripts/set_admin_password.py --print
  ```
- `FRAME_ANCESTORS`: the website origin(s) allowed to show the chat, e.g. `https://www.example.com https://example.com`. Without it, browsers refuse to show the chat on the client's site.
- `CHAT_PUBLIC_URL`: the chat app's public address (e.g. `https://chat.example.com`), shown in the admin panel's embed tag.
- `COOKIE_SECURE=true` (the default in Compose) once the admin panel is served over HTTPS.
- On a GPU with ≥ 16 GB you can raise `NUM_CTX=8192` and consider a larger `CHAT_MODEL` (run the eval first).
- With `docker-compose.no-ollama.yml` (AI APIs only):
  - **Search:** by default the backend makes the embeddings itself, in Python on the CPU (fastembed, ONNX): nothing to configure, no API key, nothing leaves the server. The first start downloads the model into the data volume (`models/`): by default `paraphrase-multilingual-mpnet-base-v2` (~1 GB on disk and in RAM, 50+ languages). For better search, `PYTHON_EMBED_MODEL=bge-m3` (~2.3 GB, ~3 GB of RAM: the same model as on Ollama). Indexing ~300 pages takes a few minutes on a few cores (`EMBED_THREADS` limits the cores).
  - **Or an embeddings API:** `EMBED_PROVIDER=api` with `EMBED_BASE_URL`, `EMBED_MODEL` and `EMBED_API_KEY`, any OpenAI-compatible `/embeddings` API. OVHcloud AI Endpoints: `https://oai.endpoints.kepler.ai.cloud.ovh.net/v1` with `EMBED_MODEL=bge-m3` (the same model as on Ollama, hosted in Europe); OpenAI: `https://api.openai.com/v1` with `text-embedding-3-small`. Without `EMBED_API_KEY`, `OPENAI_COMPATIBLE_API_KEY` (or `OPENAI_API_KEY` for OpenAI) is used. Anonymous OVHcloud calls work but allow ~2 requests per minute: use a key in production.
  - **Answers:** after the first start, pick the AI API and its key in the admin panel (Settings > AI model). "Self-hosted" is disabled, and the assistant can't answer until an API is chosen.
  - Changing the embedding model (or switching between Ollama, Python and an API, `EMBED_PROVIDER`) empties the index once; the backend then re-indexes the PDFs and re-crawls the website on its own.
  - To use an Ollama that already runs elsewhere instead: `OLLAMA_URL=http://host.docker.internal:11434` (this machine) or `http://gpu-box:11434`, with `CHAT_MODEL` and `EMBED_MODEL` pulled there. An Ollama on a Linux host must listen on an address containers reach (`OLLAMA_HOST=0.0.0.0`, firewalled).

On a platform that takes variables in its UI instead of a file (Dokploy, Coolify...), enter the same
variables there; `.env` is then optional.

## 3. HTTPS
chat-ui and admin-ui listen on `127.0.0.1:3001` and `127.0.0.1:3002` (`CHAT_PORT`/`ADMIN_PORT`; set
`CHAT_BIND`/`ADMIN_BIND=0.0.0.0` to expose them directly). Put HTTPS in front in one of two ways:

- **Your platform's proxy** (Dokploy, Coolify, Traefik, Caddy...): point `chat.<domain>` at service `chat-ui`, port 3000, and `admin.<domain>` at `admin-ui`, port 3000. Restrict the admin domain to your office/VPN addresses if the platform allows it. Set `X-Forwarded-For` to the real client address (the backend's per-IP rate limits use it).
- **The bundled nginx** (`--profile nginx`): set `CHAT_HOST`, `ADMIN_HOST` and `ADMIN_ALLOW` (office/VPN CIDR) in `.env`, and put `fullchain.pem` + `privkey.pem` in `deploy/certs/<host>/` for both hosts. With Let's Encrypt:
  ```bash
  mkdir -p deploy/certbot-www
  # first time (nginx not running yet): standalone mode
  sudo certbot certonly --standalone -d chat.<domain> -d admin.<domain>
  # copy or symlink /etc/letsencrypt/live/<host>/ into deploy/certs/<host>/
  # renewals later: certbot renew --webroot -w deploy/certbot-www, then: docker compose exec nginx nginx -s reload
  ```

## 4. Start
```bash
docker compose up -d --build                    # GPU, with your platform's proxy
docker compose --profile nginx up -d --build    # or with the bundled nginx
docker compose -f docker-compose.cpu.yml up -d --build        # no GPU
docker compose -f docker-compose.no-ollama.yml up -d --build  # AI APIs only
docker compose logs -f ollama-pull              # first start downloads ~6.5 GB of models (not with no-ollama)
docker compose ps                               # all services "healthy"
```
On a platform that deploys a Compose file from the repository (Dokploy, Coolify...), choose the file's path
there (`docker-compose.yml`, `docker-compose.cpu.yml` or `docker-compose.no-ollama.yml`).
Then open the admin panel, sign in, upload the PDFs (Documents) and click **Crawl now** (Website). Check
Overview after a few test questions. `http://localhost:3001` (or `https://chat.<domain>`) shows the
widget on its own page, to try it before it is on the client's website.

Data lives in two named volumes: `assistant-data` (PDFs, vector index, settings, conversation log) and
`ollama-models`. To use a folder instead, set `ASSISTANT_DATA=./data` (e.g. to reuse an index built with
the CLI scripts) or `OLLAMA_DATA=<path to an .ollama folder>` (models already downloaded on the host).

## 5. Add the widget to the website
On every page of the client's website, before `</body>`:
```html
<script src="https://chat.<domain>/embed.js" defer data-position="right"></script>
```
The website origin must be in `FRAME_ANCESTORS`, or browsers refuse to show the chat.

If the site declares the wrong language, set it explicitly. Some French sites declare `<html lang="en">`. Use `data-lang="fr"` in the French app's `index.html` and `data-lang="en"` in `/en/index.html`. The tag goes in the app's `index.html` (once), not in each Angular route.

## 6. WordPress site (optional)
If the website runs on WordPress, install the plugin from `wordpress-plugin/` instead of pasting the tag: it
adds the widget (in the visitor's language) and the admin pages (overview, documents, website, conversations,
settings) to the WordPress admin. Build the zip with `cd wordpress-plugin/ai-website-assistant && pnpm install
&& pnpm zip`, then upload it in Plugins > Add New. Details:
[wordpress-plugin/ai-website-assistant/readme.txt](../wordpress-plugin/ai-website-assistant/readme.txt).

- Set `ADMIN_API_TOKEN` (32+ random characters: `python -c "import secrets; print(secrets.token_urlsafe(32))"`)
  in `.env` (or the platform's variables) and redeploy the backend. Enter the same value in the plugin's
  Connection page, or as `AI_WEBSITE_ASSISTANT_API_TOKEN` in `wp-config.php`.
- The WordPress **server** calls the assistant's admin API. In the plugin's Connection page, use the admin
  panel's address followed by `/api` (e.g. `https://admin.<domain>/api`): it forwards the token to the backend.
  If the admin domain is IP-restricted, allow the WordPress server's IP. A WordPress on the same private
  network can call the backend directly instead; never publish the backend port to the internet.
- Add the WordPress site's origin to `FRAME_ANCESTORS`.

## New client
Everything client-specific is configuration; no code changes.

1. **Check the website.** Does it render without JavaScript (view the page source: is the text there)? If not, `CRAWL_RENDER_JS=true`. Which pages should not be indexed (logins, error pages, daily news)? Write them as a `CRAWL_EXCLUDE` regex. Which languages? French and English are supported (Arabic works too).
2. **`.env`:** `SITE_URL`, `SITE_PRESET`, `CRAWL_*`, `EVAL_QUESTIONS=eval/<client>/questions.json`, the admin password (`set_admin_password.py --print`), `FRAME_ANCESTORS`, `CHAT_PUBLIC_URL` (and `CHAT_HOST`/`ADMIN_HOST` with the nginx profile).
3. **Start and index:** `docker compose up -d --build`, then in the admin panel: Website > **Crawl now**, Documents > upload the PDFs (with the client's OK on which documents are public).
4. **Settings in the admin panel:** organization name (how the assistant names the company), assistant name, color, greetings and example questions (FR/EN), contact page, **business rules** (one per line, e.g. "Never quote a price for custom orders: suggest the contact form"; **Draft with AI** proposes some from the indexed site and PDFs, to review), the AI model (self-hosted by default), and **usage limits** (tokens per visitor per day, for the whole site per day and per month; recommended with a paid AI API).
5. **Quality test:** copy `eval/example/questions.json` to `eval/<client>/questions.json` and write 20 to 30 questions from the client's real pages and PDFs (facts, navigation, questions with no answer, off-topic requests). Run `eval_rag.py`, read every failure's source before changing anything, and keep the score as the client's baseline.
6. **Widget:** send the client the `<script>` tag (section 5) and the privacy wording for their site (anonymous conversation log, AI provider if a public API model is chosen).

## Operations
| Task | Command (from the project root; add `-f <file>` for the CPU or no-Ollama stack) |
|---|---|
| Health | `docker compose ps`; `docker compose exec backend python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health').read())"` |
| Logs | `docker compose logs -f backend` (chat errors, crawl and purge runs) |
| Backup | `docker compose exec backend python backend/scripts/backup.py /srv/data/backups`, then `docker compose cp backend:/srv/data/backups ./backups` (schedule daily with cron and copy off the server) |
| Restore | `docker compose stop backend`, `docker compose cp <extracted folder>/. backend:/srv/data`, `docker compose start backend` |
| Quality check | `docker compose exec backend python backend/scripts/eval_rag.py` (this client's `EVAL_QUESTIONS` file) |
| Load test | `python backend/scripts/load_test.py https://chat.<domain>/api/chat --users 5` |
| Update | `git pull && docker compose up -d --build` |
| Change admin password | new `--print` lines into `.env`, `docker compose up -d backend` |

**Automatic:** website re-crawl every `CRAWL_INTERVAL_HOURS` (default 24), and conversation-log purge after `LOG_RETENTION_DAYS` (default 90).

**Scaling:** one GPU serves a few concurrent chats (`OLLAMA_NUM_PARALLEL=2`). Answers queue beyond that. Measure with `load_test.py`. For more traffic, use a bigger GPU or vLLM. Keep a single backend replica: rate limits and the crawl lock are in-process.
