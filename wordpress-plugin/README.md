# WordPress plugin

`ai-website-assistant/` is a WordPress plugin that adds the chat widget to a WordPress site and puts the assistant's admin (documents, website index, conversations, settings, AI model) in the WordPress admin. Its user documentation is [ai-website-assistant/readme.txt](ai-website-assistant/readme.txt).

```
browser ──▶ WordPress ── /wp-json/ai-website-assistant/v1/admin?path=… ──▶ backend /admin/… (Bearer ADMIN_API_TOKEN)
   │            (manage_options + REST nonce)              directly (private network), or through the
   │                                                       admin panel's /api/admin/… (WordPress elsewhere)
   └── embed.js + iframe from chat-ui (as on any site)
```

The settings and overview pages follow this repo's admin panel (organization name, example questions, business rules with "Draft with AI",
no-Ollama mode, token usage).

- `includes/class-widget.php`: loads `embed.js` with `data-default-lang` (site language) and, for a signed-in user with a language of their own, `data-lang`. `embed.js` then picks: `data-lang`, the browser's languages, `data-default-lang`, English, keeping only supported languages.
- `includes/class-rest-proxy.php`: the only route to the backend; an allowlist of admin paths (never `/admin/login`), uploads re-encoded as multipart.
- `includes/class-admin.php`: menu, React page shells, the Connection page (PHP).
- `src/`: the React admin pages (`@wordpress/components`), built into `build/` (committed, so the plugin installs without a build).

## Local test WordPress

Needs the backend with `ADMIN_API_TOKEN` in `.env` (32+ characters), chat-ui with `FRAME_ANCESTORS` including `http://127.0.0.1:9400` (in `chat-ui/.env.local`), and Ollama.

```bash
.venv/Scripts/python wordpress-plugin/dev/make_blueprint.py   # writes dev/blueprint.local.json (git-ignored: holds the token)
```
Then start the "wordpress" server in `.claude/launch.json` (WordPress Playground on http://127.0.0.1:9400, plugin mounted from this folder, site in French). Sign in with Playground's local account `admin` / `password` if not signed in automatically. The site lives in memory: each start is a fresh WordPress.

Build after editing `src/`: `cd wordpress-plugin/ai-website-assistant && pnpm build`. Release zip: `pnpm zip`.
