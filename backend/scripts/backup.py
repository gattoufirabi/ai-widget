"""Back up everything the assistant needs to be restored: PDFs, vector DB, settings, conversation log.

    .venv\\Scripts\\python backend\\scripts\\backup.py [output-folder]          (default: ./backups)
    docker compose exec backend python backend/scripts/backup.py /srv/data/backups

The SQLite log is copied with SQLite's online backup API (consistent while the app is running).
Restore: stop the backend, extract the archive over DATA_DIR, start the backend.
"""
import sqlite3
import sys
from contextlib import closing
import tarfile
import tempfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings  # noqa: E402


def main() -> int:
    settings = get_settings()
    data = settings.resolve(settings.data_dir)
    out_dir = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path.cwd() / "backups"
    out_dir.mkdir(parents=True, exist_ok=True)
    archive = out_dir / f"site-assistant-{datetime.now():%Y%m%d-%H%M%S}.tar.gz"

    with tempfile.TemporaryDirectory() as tmp, tarfile.open(archive, "w:gz") as tar:
        if settings.log_path.exists():
            snapshot = Path(tmp) / settings.log_path.name
            # closing(): sqlite3's own context manager only commits, it doesn't close (file stays locked on Windows)
            with closing(sqlite3.connect(settings.log_path)) as src, closing(sqlite3.connect(snapshot)) as dst:
                src.backup(dst)
            tar.add(snapshot, arcname=settings.log_path.name)
        for path in (settings.pdf_path, settings.chroma_path, settings.settings_path):
            if path.exists():
                tar.add(path, arcname=path.relative_to(data).as_posix())

    print(f"Backup written: {archive} ({archive.stat().st_size / 1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
