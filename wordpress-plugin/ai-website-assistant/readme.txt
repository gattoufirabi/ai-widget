=== AI Website Assistant ===
Requires at least: 6.6
Tested up to: 7.1
Requires PHP: 8.0
Stable tag: 1.0.0

Adds an AI assistant to the website that answers visitors from your pages and PDFs, and manages it from the WordPress admin.

== Description ==

The assistant answers visitors from your website pages and PDFs, with sources, and points them to the right page. It runs in the assistant's backend (FastAPI, with a self-hosted model or an AI API), installed separately with Docker; this plugin connects WordPress to it:

* **Chat widget** on every page, in the visitor's language: their own WordPress language if they are signed in, else their browser's language, else the site language, else English (French, English and Arabic are supported).
* **Admin pages** under "AI Website Assistant": Overview (questions, answer rate, unanswered questions, token usage per period and per conversation, usage by model), Documents (upload, re-index, view text, delete), Website (index, crawl now), Conversations (search, unanswered only) and Settings (organization and assistant name, color, greetings and example questions, business rules with an AI draft, extra instructions, AI model and API keys).
* **Connection** page: the backend address and API token, and the widget's address and position.

WordPress never runs the AI and browsers never call the backend: the admin pages go through a WordPress REST route (`/wp-json/ai-website-assistant/v1/admin`), allowed to administrators only (`manage_options`), which calls the backend with the API token server-side.

== Installation ==

1. In the backend's `.env`, set `ADMIN_API_TOKEN` to a random value of at least 32 characters, e.g. `python -c "import secrets; print(secrets.token_urlsafe(32))"`, and restart the backend.
2. On the chat-ui server, add this WordPress site's address to `FRAME_ANCESTORS`, or browsers refuse to show the chat.
3. Upload the plugin zip in Plugins > Add New > Upload Plugin, and activate it.
4. In AI Website Assistant > Connection, enter the address of the assistant's admin API and the token, and the public address of the chat widget. The page shows whether the connection works. The admin API address is either:
   * the admin panel's address followed by `/api`, e.g. `https://admin.example.com/api` (simplest when WordPress is on another server; if the admin panel is restricted to some IP addresses, allow the WordPress server's), or
   * the backend itself on a private network, e.g. `http://10.0.0.5:8000` (never expose the backend to the internet).

The token and backend address can also go in `wp-config.php`, which keeps the token out of the database:

    define( 'AI_WEBSITE_ASSISTANT_API_TOKEN', '...' );
    define( 'AI_WEBSITE_ASSISTANT_BACKEND_URL', 'https://admin.example.com/api' );

== Frequently Asked Questions ==

= Crawling, re-indexing or the rules draft stops with a timeout =

They can take several minutes. The plugin asks PHP for unlimited time on those two calls, but a web server or proxy timeout (Nginx `fastcgi_read_timeout`, a host's 60-second limit) can still cut them. Raise that limit, or start the crawl from the backend; the website is also re-crawled automatically every day.

= Uploads fail =

PDF uploads go through PHP first: `upload_max_filesize` and `post_max_size` must allow the file (the backend accepts up to `MAX_UPLOAD_MB`, 50 MB by default).

= Can I hide the widget on some pages? =

Use the `ai_website_assistant_show_widget` filter: `add_filter( 'ai_website_assistant_show_widget', fn( $show ) => $show && ! is_page( 'checkout' ) );`

== Development ==

The admin pages are React (WordPress components) in `src/`, built to `build/` with `@wordpress/scripts`: `pnpm install`, then `pnpm build` (or `pnpm start` while editing), `pnpm lint:js`, and `pnpm zip` for the release zip. A local WordPress with the plugin connected to the local backend: see `wordpress-plugin/README.md`.

== Changelog ==

= 1.0.0 =
* Chat widget with the visitor's language, admin pages (with token usage and the business rules draft), connection page.
