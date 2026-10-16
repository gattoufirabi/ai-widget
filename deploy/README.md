# Deploying the website assistant

One install = one client website: its own server (or Compose project), `.env`, `data/` (PDFs, index,
log, settings) and admin panel. Nothing is shared between clients.

```
 Internet ──HTTPS──▶ nginx ─┬─▶ chat-ui  (chat.<domain>: embed.js, /embed, /api/chat)
                            └─▶ admin-ui (admin.<domain>, IP-restricted)
                                   │  internal network only (no internet)
                                   ▼
                                backend (FastAPI) ──▶ ollama (GPU: qwen3:8b + bge-m3)
                                   │
                                   └─ egress only for crawling the client's public website
```

## 1. Server
- Linux (Ubuntu 22.04/24.04), **NVIDIA GPU ≥ 16 GB VRAM recommended** (8 GB works with `qwen3:8b` and `NUM_CTX=6144`), 32 GB RAM, 50 GB disk.
- NVIDIA driver, then Docker Engine + Compose plugin + [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html). Check: `docker run --rm --gpus all nvidia/cuda:12.6.0-base-ubuntu24.04 nvidia-smi`.
- DNS: `chat.<domain>` and `admin.<domain>` → the server's public IP. Firewall: open only 80 and 443.

## 2. Configuration
```bash
git clone <repo> site-assistant && cd site-assistant
cp .env.example .env                # backend settings
cp deploy/.env.example deploy/.env  # host names, allowed website origin, admin IP range
```
In `.env` set at least:
- The client's website: `SITE_URL`, `SITE_PRESET` (`general`, or `finance` for a regulated financial firm), and `CRAWL_RENDER_JS=true` if the site is a JavaScript app (the backend image includes headless Chromium). See "New client" below.
- `ADMIN_PASSWORD_HASH` and `SECRET_KEY`: generate them on any machine with the repo and paste the two lines:
  ```bash
  python backend/scripts/set_admin_password.py --print
  ```
- On a GPU with ≥ 16 GB you can raise `NUM_CTX=8192` and consider a larger `CHAT_MODEL` (run the eval first).

In `deploy/.env`: `CHAT_HOST`, `ADMIN_HOST`, `FRAME_ANCESTORS` (the website origin(s) allowed to embed the chat), `ADMIN_ALLOW` (office/VPN CIDR).

## 3. TLS certificates
Put `fullchain.pem` + `privkey.pem` in `deploy/certs/<host>/` for both hosts. With Let's Encrypt:
```bash
mkdir -p deploy/certbot-www
# first time (nginx not running yet): standalone mode
sudo certbot certonly --standalone -d chat.<domain> -d admin.<domain>
# copy or symlink /etc/letsencrypt/live/<host>/ into deploy/certs/<host>/
# renewals later: certbot renew --webroot -w deploy/certbot-www, then: docker compose exec nginx nginx -s reload
```

## 4. Start
```bash
cd deploy
docker compose up -d --build
docker compose logs -f ollama-pull   # first start downloads ~6.5 GB of models
docker compose ps                    # all services "healthy"
```
Then open `https://admin.<domain>`, sign in, upload the PDFs (Documents) and click **Crawl now** (Website). Check Overview after a few test questions.

## 5. Add the widget to the website
On every page of the client's website, before `</body>`:
```html
<script src="https://chat.<domain>/embed.js" defer data-position="right"></script>
```
The website origin must be in `FRAME_ANCESTORS`, or browsers refuse to show the chat.

If the site declares the wrong language, set it explicitly. Some French sites declare `<html lang="en">`. Use `data-lang="fr"` in the French app's `index.html` and `data-lang="en"` in `/en/index.html`. The tag goes in the app's `index.html` (once), not in each Angular route.

## New client
Everything client-specific is configuration; no code changes.

1. **Check the website.** Does it render without JavaScript (view the page source: is the text there)? If not, `CRAWL_RENDER_JS=true`. Which pages should not be indexed (logins, error pages, daily news)? Write them as a `CRAWL_EXCLUDE` regex. Which languages? French and English are supported (Arabic works too).
2. **`.env`:** `SITE_URL`, `SITE_PRESET`, `CRAWL_*`, `EVAL_QUESTIONS=eval/<client>/questions.json`, the admin password (`set_admin_password.py --print`). **`deploy/.env`:** the client's host names and `FRAME_ANCESTORS`.
3. **Start and index:** `docker compose up -d --build`, then in the admin panel: Website > **Crawl now**, Documents > upload the PDFs (with the client's OK on which documents are public).
4. **Settings in the admin panel:** organization name (how the assistant names the company), assistant name, color, greetings and example questions (FR/EN), contact page, **business rules** (one per line, e.g. "Never quote a price for custom orders: suggest the contact form"), and the AI model (self-hosted by default).
5. **Quality test:** copy `eval/example/questions.json` to `eval/<client>/questions.json` and write 20 to 30 questions from the client's real pages and PDFs (facts, navigation, questions with no answer, off-topic requests). Run `eval_rag.py`, read every failure's source before changing anything, and keep the score as the client's baseline.
6. **Widget:** send the client the `<script>` tag (section 5) and the privacy wording for their site (anonymous conversation log, AI provider if a public API model is chosen).

## Operations
| Task | Command (from `deploy/`) |
|---|---|
| Health | `docker compose ps`; `docker compose exec backend python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health').read())"` |
| Logs | `docker compose logs -f backend` (chat errors, crawl and purge runs) |
| Backup | `docker compose exec backend python backend/scripts/backup.py /srv/data/backups` → `../data/backups/*.tar.gz` (schedule daily with cron and copy off the server) |
| Restore | `docker compose stop backend`, extract the archive into `../data/`, `docker compose start backend` |
| Quality check | `docker compose exec backend python backend/scripts/eval_rag.py` (this client's `EVAL_QUESTIONS` file) |
| Load test | `python backend/scripts/load_test.py https://chat.<domain>/api/chat --users 5` |
| Update | `git pull && docker compose up -d --build` |
| Change admin password | new `--print` lines into `.env`, `docker compose up -d backend` |

**Automatic:** website re-crawl every `CRAWL_INTERVAL_HOURS` (default 24), and conversation-log purge after `LOG_RETENTION_DAYS` (default 90).

**Scaling:** one GPU serves a few concurrent chats (`OLLAMA_NUM_PARALLEL=2`). Answers queue beyond that. Measure with `load_test.py`. For more traffic, use a bigger GPU or vLLM. Keep a single backend replica: rate limits and the crawl lock are in-process.
