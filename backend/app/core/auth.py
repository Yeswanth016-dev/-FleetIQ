"""Supabase JWT verification (HS256 secret and ES256/RS256 JWKS). Never uses a service-role key."""
from __future__ import annotations

import logging
import ssl
from dataclasses import dataclass
from functools import lru_cache
from typing import Optional

import certifi
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

from .config import Settings, get_settings

log = logging.getLogger("fleetiq.auth")
bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthContext:
    user: dict
    token: Optional[str]


@lru_cache(maxsize=4)
def _jwk_client(jwks_url: str) -> PyJWKClient:
    ssl_ctx = ssl.create_default_context(cafile=certifi.where())
    return PyJWKClient(jwks_url, cache_keys=True, lifespan=3600, ssl_context=ssl_ctx)


def _decode_supabase_jwt(token: str, settings: Settings) -> dict:
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        log.warning("JWT header parse failed: %s", exc)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc

    alg = str(header.get("alg") or "HS256")
    kid = header.get("kid")
    if alg in ("ES256", "RS256"):
        base_url = (settings.supabase_url or "").strip().rstrip("/")
        if not base_url or "YOUR-PROJECT" in base_url:
            raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Server auth JWKS URL not configured")
        jwks_url = f"{base_url}/auth/v1/.well-known/jwks.json"
        expected_issuer = f"{base_url}/auth/v1"
        try:
            signing_key = _jwk_client(jwks_url).get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                signing_key.key,
                algorithms=["ES256", "RS256"],
                audience="authenticated",
                issuer=expected_issuer,
            )
        except jwt.PyJWTError as exc:
            log.warning("Asymmetric JWT verification failed (alg=%s, kid=%s): %s", alg, kid, exc)
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc
        except Exception as exc:
            log.error("JWKS lookup failed (alg=%s, kid=%s, url=%s): %s", alg, kid, jwks_url, exc)
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Could not verify asymmetric token") from exc

    if not settings.supabase_jwt_secret or settings.supabase_jwt_secret == "your-jwt-secret":
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Server auth not configured")
    try:
        return jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.PyJWTError as exc:
        log.warning("HS256 JWT verification failed: %s", exc)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc


def current_auth(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    settings: Settings = Depends(get_settings),
) -> AuthContext:
    if not settings.auth_required:
        return AuthContext(
            user={"sub": "local-dev", "role": "authenticated"},
            token=creds.credentials if creds else None,
        )
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing bearer token")
    payload = _decode_supabase_jwt(creds.credentials, settings)
    return AuthContext(user=payload, token=creds.credentials)


def current_user(auth: AuthContext = Depends(current_auth)) -> dict:
    return auth.user
