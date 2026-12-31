import os
import datetime
from typing import Optional
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session, load_only
from database import get_db
from cache_utils import user_cache
import models
import schemas

import bcrypt

# Configuration parameters
SECRET_KEY = os.getenv("JWT_SECRET")
if not SECRET_KEY:
    raise ValueError("JWT_SECRET environment variable is not set. Please set it in your .env file.")
ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "2880"))

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/auth/login")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8'))
    except Exception:
        return False

def get_password_hash(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode('utf-8'), salt).decode('utf-8')

def create_access_token(data: dict, expires_delta: Optional[datetime.timedelta] = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.datetime.utcnow() + expires_delta
    else:
        expire = datetime.datetime.utcnow() + datetime.timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def cache_user_snapshot(user: models.User) -> models.User:
    """Store lightweight detached user snapshot (without password hash) in user_cache."""
    snapshot = models.User(
        id=user.id,
        username=user.username,
        display_name=getattr(user, "display_name", None),
        hashed_password="",
        role=user.role,
        is_active=getattr(user, "is_active", True),
        can_upload_csv=bool(getattr(user, "can_upload_csv", False)),
        last_active_at=getattr(user, "last_active_at", None),
        created_at=user.created_at,
    )
    user_cache.set(f"user:{user.username}", snapshot)
    return snapshot


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> models.User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
        token_data = schemas.TokenData(username=username, role=payload.get("role"))
    except JWTError:
        raise credentials_exception

    cached = user_cache.get(f"user:{token_data.username}")
    if cached is not None:
        return cached

    user = (
        db.query(models.User)
        .options(
            load_only(
                models.User.id,
                models.User.username,
                models.User.display_name,
                models.User.role,
                models.User.is_active,
                models.User.can_upload_csv,
                models.User.last_active_at,
                models.User.created_at,
            )
        )
        .filter(models.User.username == token_data.username)
        .first()
    )
    if user is None:
        raise credentials_exception
    if getattr(user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled. Contact an administrator.",
        )

    return cache_user_snapshot(user)

def invalidate_user_cache(username: Optional[str] = None) -> None:
    if username:
        user_cache.invalidate(f"user:{username}")
    else:
        user_cache.invalidate()

def get_current_admin(current_user: models.User = Depends(get_current_user)) -> models.User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access forbidden. Admin role required."
        )
    return current_user
