"""Write wordpress-plugin/dev/blueprint.local.json (git-ignored): a WordPress Playground setup with the
plugin active, the site in French, and the plugin connected to the local backend with ADMIN_API_TOKEN
from the project's .env. Used by the "wordpress" entry in .claude/launch.json.

    .venv\\Scripts\\python wordpress-plugin\\dev\\make_blueprint.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
env = (ROOT / ".env").read_text(encoding="utf-8")
match = re.search(r"^ADMIN_API_TOKEN=(.+)$", env, re.MULTILINE)
if not match or len(match.group(1).strip()) < 32:
    raise SystemExit("Set ADMIN_API_TOKEN (32+ characters) in .env first, then restart the backend.")
token = match.group(1).strip()

php = (
    "<?php require '/wordpress/wp-load.php';"
    "update_option('ai_website_assistant', array('backend_url' => 'http://127.0.0.1:8000',"
    " 'chat_url' => 'http://localhost:3001', 'widget_enabled' => true, 'position' => 'right'));"
    f"update_option('ai_website_assistant_api_token', {json.dumps(token)}, false);"
)
blueprint = {
    "landingPage": "/wp-admin/admin.php?page=ai-website-assistant",
    "features": {"networking": True},
    "steps": [
        # Site language French: installs the language pack (WordPress requires it), and shows the plugin's translation
        {"step": "setSiteLanguage", "language": "fr_FR"},
        {"step": "activatePlugin", "pluginPath": "ai-website-assistant/ai-website-assistant.php"},
        {"step": "runPHP", "code": php},
    ],
}
out = Path(__file__).with_name("blueprint.local.json")
out.write_text(json.dumps(blueprint, indent=2), encoding="utf-8")
print(f"Wrote {out.relative_to(ROOT)}")
