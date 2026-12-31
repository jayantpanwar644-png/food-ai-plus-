from typing import Any, Dict, Optional

from fastapi import HTTPException, status
import jwt

from app.core.config import settings


def verify_supabase_access_token(token: str) -> Dict[str, Any]:
    """Verify a Supabase Auth HS256 JWT strictly on the backend using SUPABASE_JWT_SECRET.

    Never trust unsigned claims or expose SUPABASE_JWT_SECRET / SUPABASE_SERVICE_ROLE_KEY
    to frontend clients.
    """
    secret = settings.SUPABASE_JWT_SECRET
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase JWT verification is not configured on the backend.",
        )

    issuer: Optional[str] = None
    if settings.SUPABASE_URL:
        issuer = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1"

    try:
        claims = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            audience="authenticated",
            issuer=issuer,
            options={"verify_iss": bool(issuer)},
        )
        return claims
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Supabase session token.",
        ) from exc
