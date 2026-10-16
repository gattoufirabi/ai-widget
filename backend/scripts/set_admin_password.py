"""Set the admin panel password: writes ADMIN_PASSWORD_HASH (and a random SECRET_KEY if unset) to .env.

    .venv\\Scripts\\python backend\\scripts\\set_admin_password.py              # asks for the password
    .venv\\Scripts\\python backend\\scripts\\set_admin_password.py --random     # generates one, prints it once
    ... set_admin_password.py --print    # only print the .env lines (e.g. to paste into the server's .env)

The plain password is never stored. Restart the backend afterwards.
"""
import getpass
import re
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.auth import INSECURE_SECRETS, hash_password  # noqa: E402
from app.config import PROJECT_ROOT  # noqa: E402

MIN_LENGTH = 12


def set_env(text: str, key: str, value: str) -> str:
    line = f"{key}={value}"
    pattern = re.compile(rf"^{key}=.*$", re.MULTILINE)
    return pattern.sub(lambda _: line, text) if pattern.search(text) else text.rstrip("\n") + f"\n{line}\n"


def main() -> int:
    env_path = PROJECT_ROOT / ".env"
    if "--random" in sys.argv:
        password = secrets.token_urlsafe(18)
    else:
        password = getpass.getpass("New admin password: ")
        if password != getpass.getpass("Repeat: "):
            print("Passwords do not match.")
            return 1
    if len(password) < MIN_LENGTH:
        print(f"Use at least {MIN_LENGTH} characters.")
        return 1

    if "--print" in sys.argv:
        print(f"ADMIN_PASSWORD_HASH={hash_password(password)}")
        print(f"SECRET_KEY={secrets.token_urlsafe(48)}")
        return 0

    text = env_path.read_text(encoding="utf-8") if env_path.exists() else ""
    text = set_env(text, "ADMIN_PASSWORD_HASH", hash_password(password))
    current_secret = re.search(r"^SECRET_KEY=(.*)$", text, re.MULTILINE)
    if not current_secret or current_secret.group(1).strip() in INSECURE_SECRETS:
        text = set_env(text, "SECRET_KEY", secrets.token_urlsafe(48))
        print("Generated a new SECRET_KEY.")
    env_path.write_text(text, encoding="utf-8")

    print(f"Admin password updated in {env_path}. Restart the backend to apply it.")
    if "--random" in sys.argv:
        print(f"Generated password (shown once): {password}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
