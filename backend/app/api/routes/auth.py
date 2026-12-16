from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.audit import get_audit_log
from app.core.auth import UserContext, authenticate_user, get_current_user, require_admin

router = APIRouter(prefix="/api/v1", tags=["Auth & Audit"])


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/auth/login")
async def login(payload: LoginRequest) -> dict:
    user, token = authenticate_user(payload.email, payload.password)
    get_audit_log().record(
        user_email=user.email,
        role=user.role,
        action="LOGIN",
        status="ALLOWED",
        details=f"Authenticated as {user.role}",
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "email": user.email,
            "name": user.name,
            "role": user.role,
        },
    }


@router.get("/auth/me")
async def me(user: UserContext = Depends(get_current_user)) -> dict:
    return {"email": user.email, "name": user.name, "role": user.role}


@router.get("/audit")
async def list_audit_events(
    limit: int = 50,
    user: UserContext = Depends(get_current_user),
) -> dict:
    require_admin(user)
    return {"events": get_audit_log().list_events(limit=limit)}

