# chat-ui: website assistant chat widget

Next.js 16 app (from the bundui *soho-nextjs* template, trimmed) that serves:

| Path | What |
|---|---|
| `/embed.js` | Loader script for the website: adds the chat button and opens `/embed` in an iframe. |
| `/embed` | The chat panel (inside the iframe). Query: `lang` (en/fr/ar), `theme` (light/dark), `page` (current URL). |
| `/api/chat` | Proxies to the backend's `POST /chat` and streams the SSE answer back. |
| `/api/config` | Assistant name, greeting and color (public, CORS `*`, read by `embed.js`). |

The browser never talks to the FastAPI backend directly.

## Run (dev)

```bash
pnpm install
pnpm dev --port 3001
```

Needs the backend on `BACKEND_URL` (default `http://127.0.0.1:8000`). The home page (`/`) loads the live widget, so it can be tried without a client website.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `BACKEND_URL` | `http://127.0.0.1:8000` | FastAPI backend (internal network). |
| `FRAME_ANCESTORS` | `'self'` | Sites allowed to show `/embed` in an iframe (CSP `frame-ancestors`), space-separated. Production: the client's website origin(s). Read on every request (`proxy.ts`), so changing it needs a restart, not a rebuild. |

## Embedding on the website

```html
<script src="https://<chat-host>/embed.js" defer data-position="right" data-lang="fr"></script>
```

`data-position` (`right`/`left`), `data-lang` (defaults to `<html lang>`), `data-color` (defaults to the admin setting).

## How it works
- The conversation lives in the iframe's `sessionStorage`, so it survives page changes on the website. Whether the panel is open is remembered on the site's side.
- Answer links (`links` event) and page citations ask the loader to navigate the **parent** page. The loader only follows URLs on the website's own origin.
- Markdown from the model is rendered as React elements, never as HTML. URLs written by the model are dropped, and invalid `[n]` citations are hidden.
- Arabic switches the panel to RTL; mixed-direction text uses `dir="auto"` / `<bdi>`.
- `/embed` uses next-themes' `forcedTheme` (from `?theme=`): nothing is stored, so chats embedded on pages with different themes never overwrite each other's theme through `localStorage`.
- Some sites declare the wrong `<html lang>` (e.g. `en` on a French site): set `data-lang="fr"` / `data-lang="en"` explicitly on the script tag. The backend also detects the question's language.
