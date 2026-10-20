"""Admin authentication: one admin account from .env, signed session cookie. Standard library only.
Server-to-server callers (the WordPress plugin) send `Authorization: Bearer <ADMIN_API_TOKEN>` instead.

Password hash format: pbkdf2_sha256:<iterations>:<salt b64>:<hash b64>
(create one with `backend/scripts/set_admin_password.py`). ":" rather than the usual "$" because
Docker Compose expands "$" in env files, which would corrupt the hash. Old "$" hashes still verify.
"""
import base64
import hashlib
import hmac
import json
import secrets
import time

from fastapi import Depends, HTTPException, Request

from app.config import Settings, get_settings

COOKIE_NAME = "assistant_admin"
PBKDF2_ITERATIONS = 600_000
INSECURE_SECRETS = {"", "change-me"}
MIN_API_TOKEN_CHARS = 32
API_TOKEN_USER = "api-token"


def hash_password(password: str, iterations: int = PBKDF2_ITERATIONS) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations)
    return f"pbkdf2_sha256:{iterations}:{_b64(salt)}:{_b64(digest)}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algo, iterations, salt, expected = encoded.replace("$", ":").split(":")
        if algo != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), _unb64(salt), int(iterations))
        return hmac.compare_digest(digest, _unb64(expected))
    except (ValueError, TypeError):
        return False


def create_token(username: str, secret: str, ttl_seconds: int) -> str:
    payload = _b64(json.dumps({"u": username, "exp": int(time.time()) + ttl_seconds}).encode())
    return f"{payload}.{_sign(payload, secret)}"


def verify_token(token: str, secret: str) -> str | None:
    """Username if the token is authentic and not expired."""
    try:
        payload, signature = token.split(".")
        if not hmac.compare_digest(signature, _sign(payload, secret)):
            return None
        data = json.loads(_unb64(payload))
        return data["u"] if data["exp"] > time.time() else None
    except (ValueError, KeyError, TypeError):
        return None


def admin_configured(settings: Settings) -> bool:
    return bool(settings.admin_password_hash) and settings.secret_key not in INSECURE_SECRETS


def api_token_ok(request: Request, settings: Settings) -> bool:
    """A server (e.g. the WordPress plugin) proves it is trusted with ADMIN_API_TOKEN."""
    expected = settings.admin_api_token.get_secret_value() if settings.admin_api_token else ""
    if len(expected) < MIN_API_TOKEN_CHARS:  # unset or too short: token access is off
        return False
    scheme, _, given = request.headers.get("authorization", "").partition(" ")
    return scheme.lower() == "bearer" and hmac.compare_digest(given.strip().encode(), expected.encode())


def require_admin(request: Request, settings: Settings = Depends(get_settings)) -> str:
    if api_token_ok(request, settings):
        return API_TOKEN_USER
    if not admin_configured(settings):
        raise HTTPException(503, "Admin access is not configured (set ADMIN_PASSWORD_HASH and SECRET_KEY).")
    username = verify_token(request.cookies.get(COOKIE_NAME, ""), settings.secret_key)
    if not username:
        raise HTTPException(401, "Not signed in")
    return username


def _sign(payload: str, secret: str) -> str:
    return _b64(hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest())


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))
