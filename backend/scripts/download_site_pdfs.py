"""Download the public PDFs the website links to into PDF_DIR/<site host>/, keeping the site's folders.

    .venv\\Scripts\\python backend\\scripts\\download_site_pdfs.py            # links from the last crawl
    .venv\\Scripts\\python backend\\scripts\\download_site_pdfs.py links.txt  # or your own list (one URL per line)

Only same-site URLs are fetched; files that aren't PDFs, are too big (MAX_UPLOAD_MB) or haven't changed
are skipped. Then index them: admin panel "Re-index folder" (backend running) or ingest.py (backend stopped).
"""
import sys
import time
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit, urlunsplit

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from app.config import get_settings, tls_verify  # noqa: E402
from app.rag.crawl_site import USER_AGENT, same_site  # noqa: E402


def local_path(url: str, root: Path) -> Path:
    parts = urlsplit(url)
    host = parts.netloc.lower().removeprefix("www.")
    segments = [s for s in unquote(parts.path).split("/") if s not in ("", ".", "..")]
    return root.joinpath(host, *segments)


def main() -> int:
    settings = get_settings()
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else settings.site_pdf_links_path
    if not source.exists():
        print(f"No link list at {source}: run crawl.py first.")
        return 1
    urls = [u.strip() for u in source.read_text(encoding="utf-8").splitlines() if u.strip()]
    root, limit = settings.pdf_path, settings.max_upload_mb * 1024 * 1024
    counts = {"downloaded": 0, "unchanged": 0, "skipped": 0}

    with httpx.Client(timeout=60, follow_redirects=True, verify=tls_verify(settings),
                      headers={"User-Agent": USER_AGENT}) as client:
        for url in urls:
            if not same_site(url, settings.site_url):
                print(f"  skip (other site)  {url}")
                counts["skipped"] += 1
                continue
            parts = urlsplit(url)
            safe_url = urlunsplit(parts._replace(path=quote(unquote(parts.path))))  # spaces, accents
            target = local_path(url, root)
            try:
                resp = client.get(safe_url)
            except httpx.HTTPError as exc:
                print(f"  error              {url}: {exc}")
                counts["skipped"] += 1
                continue
            data = resp.content
            if resp.status_code != 200 or not data.startswith(b"%PDF") or len(data) > limit:
                why = f"HTTP {resp.status_code}" if resp.status_code != 200 else (
                    "not a PDF" if not data.startswith(b"%PDF") else "too large")
                print(f"  skip ({why:<10}) {url}")
                counts["skipped"] += 1
                continue
            if target.exists() and target.read_bytes() == data:
                counts["unchanged"] += 1
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            counts["downloaded"] += 1
            print(f"  {len(data) / 1e6:5.2f} MB  {target.relative_to(root).as_posix()}")
            time.sleep(0.3)  # be gentle with the website

    print(f"\n{counts['downloaded']} downloaded, {counts['unchanged']} unchanged, {counts['skipped']} skipped "
          f"→ {root}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
