"""Lightweight dependency-free Firebase Cloud Messaging (HTTP v1) push sender.

Uses `python-jose` (already installed for JWT auth) + stdlib `urllib.request` so no extra
packages are needed. No-ops gracefully unless `FIREBASE_SERVICE_ACCOUNT_JSON` is set
to a Firebase service-account JSON string or file path.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
import logging
import os
import threading
import time
import urllib.error
import urllib.request
from typing import Callable, Dict, Iterable, List, Optional, Tuple

from jose import jwt

logger = logging.getLogger("vadsak.push")

FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token"
FCM_ENDPOINT_TEMPLATE = "https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"

_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="fcm-push")
_token_lock = threading.Lock()
_cached_access_token: Optional[str] = None
_cached_token_expiry: float = 0.0
_cached_project_id: Optional[str] = None


def _load_service_account() -> Optional[dict]:
    raw = (os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON") or "").strip()
    if not raw:
        return None
    try:
        if raw.startswith("{"):
            data = json.loads(raw)
        elif os.path.isfile(raw):
            with open(raw, "r", encoding="utf-8") as fh:
                data = json.load(fh)
        else:
            return None
        if not data.get("client_email") or not data.get("private_key") or not data.get("project_id"):
            return None
        return data
    except Exception as exc:
        logger.warning("Invalid FIREBASE_SERVICE_ACCOUNT_JSON configuration: %s", exc)
        return None


def is_fcm_configured() -> bool:
    return _load_service_account() is not None


def reset_token_cache() -> None:
    global _cached_access_token, _cached_token_expiry, _cached_project_id
    with _token_lock:
        _cached_access_token = None
        _cached_token_expiry = 0.0
        _cached_project_id = None


def _default_http_post(url: str, body: bytes, headers: Dict[str, str], timeout: float = 10.0) -> Tuple[int, str]:
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8", errors="replace")


def _get_oauth_access_token(
    sa: dict,
    http_post: Callable[[str, bytes, Dict[str, str]], Tuple[int, str]] = _default_http_post,
) -> Optional[str]:
    global _cached_access_token, _cached_token_expiry, _cached_project_id
    now = time.time()
    with _token_lock:
        if (
            _cached_access_token
            and _cached_project_id == sa.get("project_id")
            and now < (_cached_token_expiry - 60.0)
        ):
            return _cached_access_token

        iat = int(now)
        assertion = jwt.encode(
            {
                "iss": sa["client_email"],
                "sub": sa["client_email"],
                "aud": OAUTH_TOKEN_URL,
                "scope": FCM_SCOPE,
                "iat": iat,
                "exp": iat + 3600,
            },
            sa["private_key"],
            algorithm="RS256",
        )
        form = f"grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion={assertion}".encode("utf-8")
        status_code, resp_text = http_post(
            OAUTH_TOKEN_URL,
            form,
            {"Content-Type": "application/x-www-form-urlencoded"},
        )
        if status_code != 200:
            logger.warning("Failed to obtain FCM OAuth token (%s): %s", status_code, resp_text[:200])
            return None
        parsed = json.loads(resp_text)
        token = parsed.get("access_token")
        expires_in = float(parsed.get("expires_in", 3600))
        if token:
            _cached_access_token = token
            _cached_token_expiry = now + expires_in
            _cached_project_id = sa.get("project_id")
        return token


def send_sync_push_to_tokens(
    tokens: Iterable[str],
    kind: str,
    http_post: Callable[[str, bytes, Dict[str, str]], Tuple[int, str]] = _default_http_post,
) -> List[str]:
    """Send high-priority data-only wake-up pushes; returns tokens to prune as unregistered."""
    token_list = [t for t in dict.fromkeys(tokens) if t and t.strip()]
    if not token_list:
        return []
    sa = _load_service_account()
    if not sa:
        return []
    access_token = _get_oauth_access_token(sa, http_post=http_post)
    if not access_token:
        return []

    url = FCM_ENDPOINT_TEMPLATE.format(project_id=sa["project_id"])
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json; charset=utf-8",
    }
    stale_tokens: List[str] = []
    for tok in token_list:
        payload = json.dumps(
            {
                "message": {
                    "token": tok,
                    "data": {
                        "type": "sync",
                        "kind": kind or "expense_added",
                    },
                    "android": {
                        "priority": "HIGH",
                    },
                }
            }
        ).encode("utf-8")
        try:
            code, resp_body = http_post(url, payload, headers)
            if code in (400, 404) and ("UNREGISTERED" in resp_body or "INVALID_ARGUMENT" in resp_body or "NotFound" in resp_body):
                stale_tokens.append(tok)
            elif code >= 400:
                logger.warning("FCM push failed (%s) for token prefix %s: %s", code, tok[:8], resp_body[:160])
        except Exception as exc:
            logger.warning("FCM push request error: %s", exc)
    return stale_tokens


def _dispatch_worker(user_kinds: List[Tuple[int, str]]) -> None:
    if not user_kinds or not is_fcm_configured():
        return
    try:
        from database import SessionLocal
        import models

        db = SessionLocal()
        try:
            uid_to_kind: Dict[int, str] = {}
            for uid, kind in user_kinds:
                uid_to_kind[uid] = kind
            rows = (
                db.query(models.DeviceToken)
                .filter(models.DeviceToken.user_id.in_(list(uid_to_kind.keys())))
                .all()
            )
            if not rows:
                return
            by_kind: Dict[str, List[str]] = {}
            for r in rows:
                k = uid_to_kind.get(r.user_id, "expense_added")
                by_kind.setdefault(k, []).append(r.token)
            stale_all: List[str] = []
            for k, toks in by_kind.items():
                stale_all.extend(send_sync_push_to_tokens(toks, k))
            if stale_all:
                db.query(models.DeviceToken).filter(models.DeviceToken.token.in_(stale_all)).delete(synchronize_session=False)
                db.commit()
        finally:
            db.close()
    except Exception as exc:
        logger.warning("Background FCM dispatch failed: %s", exc)


def enqueue_user_pushes(user_kinds: List[Tuple[int, str]]) -> None:
    if not user_kinds or not is_fcm_configured():
        return
    deduped = list(dict.fromkeys((int(uid), str(kind)) for uid, kind in user_kinds))
    _executor.submit(_dispatch_worker, deduped)
