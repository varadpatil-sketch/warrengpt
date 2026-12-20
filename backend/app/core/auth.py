from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from dataclasses import dataclass
from typing import Literal

from fastapi import Header, HTTPException

Role = Literal["admin", "analyst"]

AUTH_SECRET = os.getenv("EQUITYIQ_AUTH_SECRET", "equityiq-enterprise-rbac-dev-secret-2026")

DEMO_USERS: dict[str, dict[str, str]] = {
    "admin@equityiq.ai": {
        "password": "admin123",
        "name": "Vikram Patel (Admin)",
        "role": "admin",
    },
    "analyst@equityiq.ai": {
        "password": "analyst123",
        "name": "Aarav Sharma (Analyst)",
        "role": "analyst",
    },
}


@dataclass
class UserContext:
    email: str
    name: str
    role: Role


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def create_access_token(user: UserContext, ttl_seconds: int = 604800) -> str:
    payload = {
        "sub": user.email,
        "name": user.name,
        "role": user.role,
        "exp": int(time.time()) + ttl_seconds,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    sig = hmac.new(AUTH_SECRET.encode("utf-8"), raw, hashlib.sha256).digest()
    return f"{_b64url(raw)}.{_b64url(sig)}"


def verify_access_token(token: str) -> UserContext:
    try:
        parts = token.split(".")
        if len(parts) != 2:
            raise ValueError("Invalid token format")
        raw = _b64url_decode(parts[0])
        sig = _b64url_decode(parts[1])
        expected = hmac.new(AUTH_SECRET.encode("utf-8"), raw, hashlib.sha256).digest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("Invalid signature")
        payload = json.loads(raw.decode("utf-8"))
        if payload.get("exp", 0) < time.time():
            raise ValueError("Token expired")
        role: Role = "admin" if payload.get("role") == "admin" else "analyst"
        return UserContext(
            email=payload["sub"],
            name=payload.get("name", payload["sub"]),
            role=role,
        )
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"Unauthorized: {exc}") from exc


def authenticate_user(email: str, password: str) -> tuple[UserContext, str]:
    rec = DEMO_USERS.get(email.strip().lower())
    if not rec or rec["password"] != password:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    user = UserContext(
        email=email.strip().lower(),
        name=rec["name"],
        role=rec["role"],  # type: ignore[arg-type]
    )
    return user, create_access_token(user)


async def get_current_user(authorization: str | None = Header(default=None)) -> UserContext:
    """
    Resolve the authenticated user from Bearer token.
    If no Authorization header is sent, defaults to least-privilege 'analyst' role.
    """
    if not authorization:
        return UserContext(email="analyst@equityiq.ai", name="Aarav Sharma (Analyst)", role="analyst")
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Invalid Authorization header")
    token = authorization.split(" ", 1)[1].strip()
    return verify_access_token(token)


def require_admin(user: UserContext) -> None:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin role required for this resource")

