import hashlib
import secrets
from time import time
from threading import Lock
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Response, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import select, delete
from sqlalchemy.orm import Session
from . import db

router = APIRouter(prefix="/api/auth")
DB = Annotated[Session, Depends(db.session)]
bearer = HTTPBearer(auto_error=False)
ITERATIONS = 600_000
LIFETIME = 8 * 3600
REMEMBER_SECONDS = 14 * 24 * 3600
COOKIE = "recovery_remember"
COOKIE_PATH = "/api/auth"


class Credentials(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_.-]{3,64}$")
    password: SecretStr
    remember_me: bool = Field(default=False, strict=True)


class Identity(BaseModel):
    username: str


class Access(Identity):
    access_token: str
    token_type: str = "bearer"
    expires_at: int


def password_hash(secret: SecretStr, salt: bytes, iterations: int) -> bytes:
    return hashlib.pbkdf2_hmac(
        "sha256", secret.get_secret_value().encode(), salt, iterations
    )


def fingerprint(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def clear_cookie(response: Response) -> None:
    response.delete_cookie(
        COOKIE, path=COOKIE_PATH, httponly=True, secure=True, samesite="strict"
    )


def consume_grant(s: Session, request: Request) -> db.RememberedSession | None:
    # Atomic consumption prevents replay, including two concurrent restores.
    secret = request.cookies.get(COOKIE)
    if not secret or len(secret) != 43:
        return None
    grant = s.scalar(
        delete(db.RememberedSession)
        .where(db.RememberedSession.digest == fingerprint(secret))
        .returning(db.RememberedSession)
    )
    if grant and grant.login_id is not None:
        s.execute(
            delete(db.Login).filter_by(id=grant.login_id, account_id=grant.account_id)
        )
    return grant


def issue(
    s: Session, user: db.Account, response: Response, remember_until: int | None
) -> Access:
    token = secrets.token_urlsafe(32)
    now = int(time())
    s.execute(delete(db.Login).where(db.Login.expires <= now))
    s.execute(delete(db.RememberedSession).where(db.RememberedSession.expires <= now))
    expires = min(now + LIFETIME, remember_until or now + LIFETIME)
    login = db.Login(account_id=user.id, digest=fingerprint(token), expires=expires)
    s.add(login)
    if remember_until:
        s.flush()
        secret = secrets.token_urlsafe(32)
        s.add(
            db.RememberedSession(
                account_id=user.id,
                login_id=login.id,
                digest=fingerprint(secret),
                expires=remember_until,
            )
        )
        response.set_cookie(
            COOKIE,
            secret,
            max_age=remember_until - now,
            path=COOKIE_PATH,
            httponly=True,
            secure=True,
            samesite="strict",
        )
    response.headers["Cache-Control"] = "no-store"
    return Access(username=user.username, access_token=token, expires_at=expires)


def sign_in(
    s: Session, user: db.Account, request: Request, response: Response, remember: bool
) -> Access:
    if COOKIE in request.cookies:
        consume_grant(s, request)
        clear_cookie(response)
    return issue(
        s, user, response, int(time()) + REMEMBER_SECONDS if remember else None
    )


@router.post("/restore")
def restore(s: DB, request: Request, response: Response) -> Access | None:
    if (
        request.headers.get("x-recovery-restore") != "1"
        or request.headers.get("sec-fetch-site", "same-origin") != "same-origin"
    ):
        raise HTTPException(403, "Same-origin restoration required")
    response.headers["Cache-Control"] = "no-store"
    grant = consume_grant(s, request)
    if grant is None:
        return None
    if grant.expires <= int(time()):
        clear_cookie(response)
        return None
    user = s.get(db.Account, grant.account_id)
    if not user:
        clear_cookie(response)
        return None
    return issue(s, user, response, grant.expires)


# Per-process limit for the local service, keyed by client IP.
_attempts: dict[str, list[float]] = {}
_lock = Lock()


def throttle(request: Request) -> None:
    host = request.client.host if request.client else "local"
    now = time()
    with _lock:
        recent = [t for t in _attempts.get(host, []) if now - t < 60]
        if len(recent) >= 30:
            raise HTTPException(429, "Try again later", headers={"Retry-After": "60"})
        _attempts[host] = recent + [now]


def valid_credentials(body: Credentials) -> Credentials:
    password = body.password.get_secret_value()
    if not 15 <= len(password) <= 256 or not password.strip():
        raise HTTPException(422, "Use a password of 15 to 256 characters")
    body.username = body.username.lower()
    return body


@router.post("/register", dependencies=[Depends(throttle)])
def register(
    s: DB,
    request: Request,
    response: Response,
    body: Annotated[Credentials, Depends(valid_credentials)],
) -> Access:
    salt = secrets.token_bytes(16)
    account = db.Account(
        username=body.username,
        salt=salt,
        digest=password_hash(body.password, salt, ITERATIONS),
        iterations=ITERATIONS,
    )
    if s.scalar(select(db.Account.id).filter_by(username=body.username)):
        raise HTTPException(409, "Username unavailable")
    s.add(account)
    s.flush()
    return sign_in(s, account, request, response, body.remember_me)


@router.post("/login", dependencies=[Depends(throttle)])
def login(
    s: DB,
    request: Request,
    response: Response,
    body: Annotated[Credentials, Depends(valid_credentials)],
) -> Access:
    user = s.scalar(select(db.Account).filter_by(username=body.username))
    digest = password_hash(
        body.password,
        user.salt if user else bytes(16),
        user.iterations if user else ITERATIONS,
    )
    if not user or not secrets.compare_digest(user.digest, digest):
        raise HTTPException(401, "Invalid credentials")
    return sign_in(s, user, request, response, body.remember_me)


def require_account(
    s: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> db.Account:
    row = None
    if credentials and len(credentials.credentials) == 43:
        row = s.scalar(
            select(db.Login).where(
                db.Login.digest == fingerprint(credentials.credentials),
                db.Login.expires > int(time()),
            )
        )
    if not row:
        raise HTTPException(
            401, "Login required", headers={"WWW-Authenticate": "Bearer"}
        )
    s.info.update(account_id=row.account_id, login_id=row.id)
    return s.get(db.Account, row.account_id)


@router.get("/me")
def me(user: Annotated[db.Account, Depends(require_account)]) -> Identity:
    return Identity(username=user.username)


@router.post("/logout", status_code=204)
def logout(
    s: DB, response: Response, user: Annotated[db.Account, Depends(require_account)]
) -> None:
    s.execute(
        delete(db.RememberedSession).filter_by(
            login_id=s.info["login_id"], account_id=user.id
        )
    )
    clear_cookie(response)
    response.headers["Cache-Control"] = "no-store"
    s.execute(delete(db.Login).filter_by(id=s.info["login_id"], account_id=user.id))
