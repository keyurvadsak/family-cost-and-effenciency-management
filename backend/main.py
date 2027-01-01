from datetime import datetime as _dt, timedelta as _td
from fastapi import FastAPI, Depends, HTTPException, status, File, UploadFile, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel
from sqlalchemy import event, text, func, distinct
from sqlalchemy.orm import Session
from contextlib import asynccontextmanager
from typing import List, Optional

import models
import schemas
import auth
import consolidated_service
import push_sender
from database import engine, Base, get_db

# Lifespan manager to handle database startup seeding
@asynccontextmanager
async def lifespan(app: FastAPI):
    dialect = engine.dialect.name
    required_tables = {
        "users", "family_members", "notifications", "family_expenses",
        "businesses", "business_records", "business_investments",
        "consolidated_transactions", "consolidated_splits", "consolidated_accounts",
        "financial_years", "audit_logs", "device_tokens", "notification_preferences",
    }
    index_ddl = [
        "CREATE INDEX IF NOT EXISTS ix_family_expense_member_id ON family_expenses (family_member_id)",
        "CREATE INDEX IF NOT EXISTS ix_family_expense_date ON family_expenses (date)",
        "CREATE INDEX IF NOT EXISTS ix_family_expense_member_date ON family_expenses (family_member_id, date)",
        "CREATE INDEX IF NOT EXISTS ix_biz_record_biz_id ON business_records (business_id)",
        "CREATE INDEX IF NOT EXISTS ix_biz_record_date ON business_records (date)",
        "CREATE INDEX IF NOT EXISTS ix_biz_record_biz_date ON business_records (business_id, date)",
        "CREATE INDEX IF NOT EXISTS ix_biz_inv_biz_id ON business_investments (business_id)",
        "CREATE INDEX IF NOT EXISTS ix_biz_inv_biz_date ON business_investments (business_id, date)",
        "CREATE INDEX IF NOT EXISTS ix_consolidated_tx_date_id ON consolidated_transactions (date, id)",
        "CREATE INDEX IF NOT EXISTS ix_consolidated_tx_fy_date ON consolidated_transactions (financial_year, date)",
        "CREATE INDEX IF NOT EXISTS ix_consolidated_split_tx_id ON consolidated_splits (transaction_id)",
        "CREATE INDEX IF NOT EXISTS ix_consolidated_split_acc_type ON consolidated_splits (account_name, account_type)",
        "CREATE INDEX IF NOT EXISTS ix_notifications_user_read ON notifications (user_id, is_read, created_at)",
        "CREATE INDEX IF NOT EXISTS ix_financial_years_start_date ON financial_years (start_date)",
        "CREATE INDEX IF NOT EXISTS ix_audit_logs_created_at ON audit_logs (created_at)",
        "CREATE INDEX IF NOT EXISTS ix_consolidated_tx_created_at ON consolidated_transactions (created_at)",
        "CREATE INDEX IF NOT EXISTS ix_users_role_active ON users (role, is_active)",
        "CREATE INDEX IF NOT EXISTS ix_businesses_mgr_archived ON businesses (manager_id, is_archived)",
    ]

    needs_ddl = True
    has_users = False
    has_fys = False

    if dialect != "sqlite":
        try:
            with engine.connect() as conn:
                check_row = conn.execute(text("""
                    SELECT
                        (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND table_name = ANY(:tbls)) AS tbl_cnt,
                        (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND (
                            (table_name='family_members' AND column_name IN ('cashbook_accounts','mention_keywords','avatar_color','is_active','expense_notify_user_ids')) OR
                            (table_name='users' AND column_name IN ('display_name','is_active','can_upload_csv','last_active_at')) OR
                            (table_name='businesses' AND column_name='is_archived') OR
                            (table_name='financial_years' AND column_name IN ('is_locked','is_default')) OR
                            (table_name='notifications' AND column_name IN ('params','read_at'))
                        )) AS col_cnt,
                        (SELECT COUNT(*) FROM pg_indexes WHERE schemaname='public' AND indexname = ANY(:idxs)) AS idx_cnt,
                        (SELECT EXISTS(SELECT 1 FROM users)) AS has_u,
                        (SELECT EXISTS(SELECT 1 FROM financial_years)) AS has_fy
                """), {
                    "tbls": list(required_tables),
                    "idxs": [
                        "ix_family_expense_member_id", "ix_family_expense_date", "ix_family_expense_member_date",
                        "ix_biz_record_biz_id", "ix_biz_record_date", "ix_biz_record_biz_date",
                        "ix_biz_inv_biz_id", "ix_biz_inv_biz_date", "ix_consolidated_tx_date_id",
                        "ix_consolidated_tx_fy_date", "ix_consolidated_split_tx_id", "ix_consolidated_split_acc_type",
                        "ix_notifications_user_read", "ix_financial_years_start_date", "ix_audit_logs_created_at",
                        "ix_consolidated_tx_created_at", "ix_users_role_active", "ix_businesses_mgr_archived",
                    ],
                }).first()
                if check_row and check_row[0] >= len(required_tables) and check_row[1] >= 14 and check_row[2] >= 18:
                    needs_ddl = False
                    has_users = bool(check_row[3])
                    has_fys = bool(check_row[4])
        except Exception:
            needs_ddl = True

    if needs_ddl:
        # Create tables
        Base.metadata.create_all(bind=engine)

        # Ensure performance indexes & column migrations exist on existing tables (idempotent)
        with engine.begin() as conn:
            if dialect == "sqlite":
                for stmt in index_ddl:
                    try:
                        conn.execute(text(stmt))
                    except Exception as idx_err:
                        print(f"Index DDL skipped ({stmt}): {idx_err}")
                try:
                    fm_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(family_members)")).fetchall()}
                    if "cashbook_accounts" not in fm_cols:
                        conn.execute(text("ALTER TABLE family_members ADD COLUMN cashbook_accounts TEXT NOT NULL DEFAULT '[]'"))
                    if "mention_keywords" not in fm_cols:
                        conn.execute(text("ALTER TABLE family_members ADD COLUMN mention_keywords TEXT NOT NULL DEFAULT '[]'"))
                    if "avatar_color" not in fm_cols:
                        conn.execute(text("ALTER TABLE family_members ADD COLUMN avatar_color TEXT"))
                    if "is_active" not in fm_cols:
                        conn.execute(text("ALTER TABLE family_members ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"))
                    if "expense_notify_user_ids" not in fm_cols:
                        conn.execute(text("ALTER TABLE family_members ADD COLUMN expense_notify_user_ids TEXT NOT NULL DEFAULT '[]'"))

                    u_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(users)")).fetchall()}
                    if "display_name" not in u_cols:
                        conn.execute(text("ALTER TABLE users ADD COLUMN display_name TEXT"))
                    if "is_active" not in u_cols:
                        conn.execute(text("ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"))
                    if "can_upload_csv" not in u_cols:
                        conn.execute(text("ALTER TABLE users ADD COLUMN can_upload_csv BOOLEAN NOT NULL DEFAULT 0"))
                    if "last_active_at" not in u_cols:
                        conn.execute(text("ALTER TABLE users ADD COLUMN last_active_at DATETIME"))

                    b_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(businesses)")).fetchall()}
                    if "is_archived" not in b_cols:
                        conn.execute(text("ALTER TABLE businesses ADD COLUMN is_archived BOOLEAN NOT NULL DEFAULT 0"))

                    fy_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(financial_years)")).fetchall()}
                    if "is_locked" not in fy_cols:
                        conn.execute(text("ALTER TABLE financial_years ADD COLUMN is_locked BOOLEAN NOT NULL DEFAULT 0"))
                    if "is_default" not in fy_cols:
                        conn.execute(text("ALTER TABLE financial_years ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT 0"))
                    n_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(notifications)")).fetchall()}
                    if "params" not in n_cols:
                        conn.execute(text("ALTER TABLE notifications ADD COLUMN params TEXT NOT NULL DEFAULT '{}'"))
                    if "read_at" not in n_cols:
                        conn.execute(text("ALTER TABLE notifications ADD COLUMN read_at DATETIME"))
                except Exception as col_err:
                    print(f"Column migration note: {col_err}")
            else:
                pg_ddl = ";\n".join(
                    index_ddl
                    + [
                        "ALTER TABLE family_members ADD COLUMN IF NOT EXISTS cashbook_accounts JSONB NOT NULL DEFAULT '[]'::jsonb",
                        "ALTER TABLE family_members ADD COLUMN IF NOT EXISTS mention_keywords JSONB NOT NULL DEFAULT '[]'::jsonb",
                        "ALTER TABLE family_members ADD COLUMN IF NOT EXISTS avatar_color TEXT",
                        "ALTER TABLE family_members ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE",
                        "ALTER TABLE family_members ADD COLUMN IF NOT EXISTS expense_notify_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb",
                        "ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT",
                        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE",
                        "ALTER TABLE users ADD COLUMN IF NOT EXISTS can_upload_csv BOOLEAN NOT NULL DEFAULT FALSE",
                        "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMP",
                        "ALTER TABLE businesses ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE",
                        "ALTER TABLE financial_years ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE",
                        "ALTER TABLE financial_years ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT FALSE",
                        "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS params JSONB NOT NULL DEFAULT '{}'::jsonb",
                        "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMP",
                    ]
                )
                try:
                    conn.execute(text(pg_ddl))
                except Exception as ddl_err:
                    print(f"Batched DDL note: {ddl_err}")

    if needs_ddl or not has_users or not has_fys:
        # Initialize first admin / seed financial years if empty
        db = next(get_db())
        try:
            if not has_users and db.query(models.User.id).limit(1).first() is None:
                import os
                import auth
                first_admin_user = os.getenv("FIRST_ADMIN_USER")
                first_admin_pwd = os.getenv("FIRST_ADMIN_PASSWORD")
                if first_admin_user and first_admin_pwd:
                    admin_user = models.User(
                        username=first_admin_user,
                        hashed_password=auth.get_password_hash(first_admin_pwd),
                        role="admin"
                    )
                    db.add(admin_user)
                    db.commit()
                    print(f"Created initial admin user: {first_admin_user}")
                else:
                    print("No users found. To create an initial admin, set FIRST_ADMIN_USER and FIRST_ADMIN_PASSWORD in .env")

            if not has_fys and db.query(models.FinancialYear.id).limit(1).first() is None:
                today = schemas.ist_today()
                cur_fy_start_year = today.year if today.month >= 4 else today.year - 1
                for offset in range(4):
                    y = cur_fy_start_year - offset
                    db.add(
                        models.FinancialYear(
                            label=f"FY {y}-{str(y + 1)[-2:]}",
                            start_date=dt_mod.date(y, 4, 1),
                            end_date=dt_mod.date(y + 1, 3, 31),
                        )
                    )
                db.commit()
        except Exception as e:
            print("Error during initial admin setup:", e)
            db.rollback()
        finally:
            db.close()
    yield

app = FastAPI(
    title="Joint Family Expense & Business Manager API",
    description="Backend services for joint family financials and business ledgers.",
    version="1.0.0",
    lifespan=lifespan
)

# Enable GZip compression for faster JSON transfers (70-90% smaller payloads)
app.add_middleware(GZipMiddleware, minimum_size=500)

# Configure CORS for React frontend connection
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict to frontend domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def root():
    return {"message": "Welcome to the Joint Family Expense & Business Manager API!"}

@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.get("/api/health")
def fast_health_check():
    """Zero-DB readiness probe for Render wake-up and mobile cold-start checks."""
    return {"status": "ok", "service": "vadsak-parivar-api"}


@app.get("/api/capabilities", response_model=schemas.CapabilitiesResponse)
def get_capabilities():
    return schemas.CapabilitiesResponse(
        push_devices=push_sender.is_fcm_configured(),
        notification_preferences=True,
        burst_grouping=True,
        unread_count=True,
        reminder_schedules=False,
        auto_rules=True,
        csv_upload_permissions=True,
    )

# ----------------- AUTH ENDPOINTS -----------------
@app.post("/api/auth/register", response_model=schemas.UserResponse, status_code=status.HTTP_201_CREATED)
def register_user(user_data: schemas.UserCreate, db: Session = Depends(get_db)):
    # Check if username exists
    existing = db.query(models.User).filter(models.User.username == user_data.username).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username is already registered.")
    
    hashed_pwd = auth.get_password_hash(user_data.password)
    new_user = models.User(
        username=user_data.username,
        display_name=user_data.display_name,
        hashed_password=hashed_pwd,
        role=user_data.role or "member",
        is_active=True,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    auth.invalidate_user_cache(new_user.username)
    from cache_utils import entity_cache
    entity_cache.invalidate("users")
    return new_user

@app.post("/api/auth/login", response_model=schemas.Token)
def login_user(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == form_data.username).first()
    if not user or not auth.verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if getattr(user, "is_active", True) is False:
        raise HTTPException(status_code=403, detail="Account is disabled. Contact an administrator.")

    import datetime as dt_mod
    user.last_active_at = dt_mod.datetime.utcnow()
    db.commit()
    auth.cache_user_snapshot(user)
    access_token = auth.create_access_token(data={"sub": user.username, "role": user.role})
    return {"access_token": access_token, "token_type": "bearer"}

# Support raw JSON bodies for login as well (highly useful for standard React axios requests)
class JSONLoginRequest(BaseModel):
    username: str
    password: str

@app.post("/api/auth/login-json", response_model=schemas.Token)
def login_user_json(payload: JSONLoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == payload.username).first()
    if not user or not auth.verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password"
        )
    if getattr(user, "is_active", True) is False:
        raise HTTPException(status_code=403, detail="Account is disabled. Contact an administrator.")

    import datetime as dt_mod
    user.last_active_at = dt_mod.datetime.utcnow()
    db.commit()
    auth.cache_user_snapshot(user)
    access_token = auth.create_access_token(data={"sub": user.username, "role": user.role})
    return {"access_token": access_token, "token_type": "bearer"}

@app.get("/api/auth/me", response_model=schemas.UserResponse)
def get_user_profile(current_user: models.User = Depends(auth.get_current_user)):
    return current_user

@app.get("/api/users", response_model=List[schemas.UserResponse])
def get_users(db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    from cache_utils import entity_cache
    cached = entity_cache.get("users")
    if cached is not None:
        return cached
    rows = db.query(models.User).order_by(models.User.username).all()
    res = [schemas.UserResponse.model_validate(r).model_dump() for r in rows]
    entity_cache.set("users", res)
    return res


def _write_audit(
    db: Session,
    actor: models.User,
    action: str,
    entity_type: str,
    entity_id: Optional[int] = None,
    entity_label: Optional[str] = None,
    before_data: Optional[dict] = None,
    after_data: Optional[dict] = None,
):
    db.add(
        models.AuditLog(
            actor_user_id=actor.id,
            actor_username=actor.username,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            entity_label=entity_label,
            before_data=before_data,
            after_data=after_data,
        )
    )
    from cache_utils import entity_cache
    entity_cache.invalidate("admin_overview")
    entity_cache.invalidate("audit_logs:")


# ----------------- FAMILY MEMBER ENDPOINTS -----------------
def _user_display_label(user: models.User) -> str:
    dn = (getattr(user, "display_name", None) or "").strip()
    return dn or user.username


def _resolve_family_event_recipients(
    db: Session,
    member: models.FamilyMember,
    actor_user_id: Optional[int],
) -> List[int]:
    """Admins UNION member.expense_notify_user_ids MINUS actor (with sole-actor fallback)."""
    admins = db.query(models.User).filter(models.User.role == "admin", models.User.is_active == True).all()  # noqa: E712
    recipients: List[int] = [adm.id for adm in admins]
    for extra_uid in (getattr(member, "expense_notify_user_ids", None) or []):
        uid = int(extra_uid)
        if uid not in recipients:
            recipients.append(uid)
    if actor_user_id is not None:
        filtered = [uid for uid in recipients if uid != actor_user_id]
        if filtered:
            return filtered
        # Single-admin / sole-recipient fallback: avoid silently dropping all alerts when the actor is the only recipient
        if actor_user_id in recipients:
            return [actor_user_id]
    return recipients


def _format_inr_compact_text(amount: float) -> str:
    return f"₹{int(round(amount)):,}" if float(amount).is_integer() else f"₹{amount:,.2f}"


def _push_notification(
    db: Session,
    user_id: int,
    title: str,
    message: str,
    kind: str,
    actor_user_id: Optional[int] = None,
    family_member_id: Optional[int] = None,
    action_url: Optional[str] = None,
    params: Optional[dict] = None,
    burst_window_seconds: int = 0,
):
    now_utc = _dt.utcnow()
    payload_params = dict(params or {})
    merged = False
    if burst_window_seconds > 0 and actor_user_id is not None and family_member_id is not None:
        cutoff = now_utc - _td(seconds=burst_window_seconds)
        existing = (
            db.query(models.Notification)
            .filter(
                models.Notification.user_id == user_id,
                models.Notification.actor_user_id == actor_user_id,
                models.Notification.family_member_id == family_member_id,
                models.Notification.kind == kind,
                models.Notification.is_read == False,  # noqa: E712
                models.Notification.created_at >= cutoff,
            )
            .order_by(models.Notification.id.desc())
            .first()
        )
        if existing is not None:
            prev_params = dict(existing.params or {})
            prev_count = int(prev_params.get("count", 1) or 1)
            new_count = prev_count + int(payload_params.get("count", 1) or 1)
            prev_amt = float(prev_params.get("amount", 0.0) or 0.0)
            new_amt = prev_amt + float(payload_params.get("amount", 0.0) or 0.0)
            actor_name = payload_params.get("actor_name") or prev_params.get("actor_name") or ""
            member_name = payload_params.get("member_name") or prev_params.get("member_name") or ""
            merged_params = {
                **prev_params,
                **payload_params,
                "count": new_count,
                "amount": round(new_amt, 2),
            }
            existing.params = merged_params
            existing.title = f"{member_name} · {new_count} નવા ખર્ચ" if member_name else title
            existing.message = f"{actor_name} એ {_format_inr_compact_text(new_amt)} ના {new_count} ખર્ચ ઉમેર્યા"
            existing.created_at = now_utc
            merged = True

    if not merged:
        db.add(
            models.Notification(
                user_id=user_id,
                actor_user_id=actor_user_id,
                family_member_id=family_member_id,
                title=title,
                message=message,
                kind=kind,
                action_url=action_url,
                params=payload_params,
                is_read=False,
                created_at=now_utc,
            )
        )
    from cache_utils import entity_cache
    entity_cache.invalidate(f"notif:{user_id}")
    entity_cache.invalidate("admin_notifications")
    pending = db.info.setdefault("_pending_fcm_pushes", [])
    pending.append((user_id, kind))


@event.listens_for(Session, "after_commit")
def _flush_pending_fcm_pushes(session: Session):
    pending = session.info.pop("_pending_fcm_pushes", None)
    if pending:
        push_sender.enqueue_user_pushes(pending)


@event.listens_for(Session, "after_rollback")
def _clear_pending_fcm_pushes(session: Session):
    session.info.pop("_pending_fcm_pushes", None)


@app.get("/api/family-members", response_model=List[schemas.FamilyMemberResponse])
def get_family_members(db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    from cache_utils import entity_cache
    cached = entity_cache.get("family_members")
    if cached is not None:
        return cached
    rows = db.query(models.FamilyMember).order_by(models.FamilyMember.name).all()
    res = [schemas.FamilyMemberResponse.model_validate(r).model_dump() for r in rows]
    entity_cache.set("family_members", res)
    return res

@app.post("/api/family-members", response_model=schemas.FamilyMemberResponse, status_code=status.HTTP_201_CREATED)
def create_family_member(
    member_data: schemas.FamilyMemberCreate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    existing = db.query(models.FamilyMember).filter(models.FamilyMember.name == member_data.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Family head name already exists.")
    
    new_member = models.FamilyMember(
        name=member_data.name,
        avatar_color=member_data.avatar_color,
        is_active=member_data.is_active,
        allowed_user_ids=member_data.allowed_user_ids,
        expense_notify_user_ids=member_data.expense_notify_user_ids,
        cashbook_accounts=member_data.cashbook_accounts or ["ALL_EXPENSES"],
        mention_keywords=member_data.mention_keywords,
    )
    db.add(new_member)
    db.commit()
    db.refresh(new_member)

    for uid in (member_data.allowed_user_ids or []):
        if uid != admin_user.id:
            _push_notification(
                db,
                user_id=uid,
                actor_user_id=admin_user.id,
                family_member_id=new_member.id,
                title=f"{new_member.name} · ખર્ચ ખાતામાં ઉમેરો",
                message=f"એડમિને તમને {new_member.name} ના પારિવારિક ખર્ચમાં નોંધ કરવા માટે ઉમેર્યા છે.",
                kind="add_expense_reminder",
                action_url=f"/dashboard/expenses?member={new_member.id}&add=1",
            )
    _write_audit(
        db,
        admin_user,
        action="member.created",
        entity_type="family_member",
        entity_id=new_member.id,
        entity_label=new_member.name,
        after_data={"mention_keywords": new_member.mention_keywords, "allowed_user_ids": new_member.allowed_user_ids},
    )
    db.commit()

    from cache_utils import entity_cache
    entity_cache.invalidate("family_members")
    entity_cache.invalidate("expenses_feed:bhega")
    return new_member

@app.patch("/api/family-members/{id}", response_model=schemas.FamilyMemberResponse)
def update_family_member_profile(
    id: int,
    payload: schemas.FamilyMemberUpdate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")

    before = {
        "name": member.name,
        "avatar_color": getattr(member, "avatar_color", None),
        "is_active": getattr(member, "is_active", True),
        "allowed_user_ids": list(member.allowed_user_ids or []),
        "expense_notify_user_ids": list(getattr(member, "expense_notify_user_ids", []) or []),
    }
    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Member name cannot be empty.")
        conflict = db.query(models.FamilyMember).filter(models.FamilyMember.name == clean_name, models.FamilyMember.id != id).first()
        if conflict:
            raise HTTPException(status_code=400, detail="Family member name already exists.")
        member.name = clean_name
    if payload.avatar_color is not None:
        member.avatar_color = payload.avatar_color
    if payload.is_active is not None:
        member.is_active = payload.is_active
    if payload.allowed_user_ids is not None:
        member.allowed_user_ids = [int(uid) for uid in dict.fromkeys(payload.allowed_user_ids)]
    if payload.expense_notify_user_ids is not None:
        member.expense_notify_user_ids = [int(uid) for uid in dict.fromkeys(payload.expense_notify_user_ids)]
    if payload.mention_keywords is not None:
        member.mention_keywords = [k.strip() for k in dict.fromkeys(payload.mention_keywords) if k and k.strip()]
    if payload.cashbook_accounts is not None:
        member.cashbook_accounts = [a.strip() for a in dict.fromkeys(payload.cashbook_accounts) if a and a.strip()] or ["ALL_EXPENSES"]

    after = {
        "name": member.name,
        "avatar_color": member.avatar_color,
        "is_active": member.is_active,
        "allowed_user_ids": list(member.allowed_user_ids or []),
        "expense_notify_user_ids": list(member.expense_notify_user_ids or []),
        "mention_keywords": list(member.mention_keywords or []),
    }
    _write_audit(
        db,
        admin_user,
        action="member.updated",
        entity_type="family_member",
        entity_id=member.id,
        entity_label=member.name,
        before_data=before,
        after_data=after,
    )
    db.commit()
    db.refresh(member)
    from cache_utils import entity_cache
    entity_cache.invalidate("family_members")
    entity_cache.invalidate(f"expenses_feed:{id}")
    entity_cache.invalidate("expenses_feed:bhega")
    entity_cache.invalidate("admin_overview")
    return member


@app.patch("/api/family-members/{id}/access", response_model=schemas.FamilyMemberResponse)
def update_family_member_access(
    id: int,
    access_data: schemas.FamilyMemberUpdateAccess,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")
    
    if access_data.allowed_user_ids is not None:
        if access_data.allowed_user_ids:
            users = db.query(models.User).filter(models.User.id.in_(access_data.allowed_user_ids)).all()
            if len(users) != len(set(access_data.allowed_user_ids)):
                raise HTTPException(status_code=404, detail="One or more users not found.")

    prev_ids = set(member.allowed_user_ids or [])
    new_ids = list(access_data.allowed_user_ids or [])
    member.allowed_user_ids = new_ids

    for uid in new_ids:
        if uid not in prev_ids and uid != admin_user.id:
            _push_notification(
                db,
                user_id=uid,
                actor_user_id=admin_user.id,
                family_member_id=member.id,
                title=f"{member.name} · ખર્ચ ઉમેરો",
                message=f"{admin_user.username} એ તમને {member.name} ના ખર્ચ ખાતામાં ઉમેર્યા છે — કૃપા કરીને તમારો ખર્ચ ઉમેરો.",
                kind="add_expense_reminder",
                action_url=f"/dashboard/expenses?member={member.id}&add=1",
            )

    db.commit()
    db.refresh(member)
    from cache_utils import entity_cache
    entity_cache.invalidate("family_members")
    entity_cache.invalidate("admin_overview")
    return member


@app.patch("/api/family-members/{id}/rules", response_model=schemas.FamilyMemberResponse)
def update_family_member_rules(
    id: int,
    payload: schemas.FamilyMemberRulesUpdate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")

    before_kw = list(member.mention_keywords or [])
    member.cashbook_accounts = [a.strip() for a in payload.cashbook_accounts if a and a.strip()] or ["ALL_EXPENSES"]
    member.mention_keywords = [k.strip() for k in payload.mention_keywords if k and k.strip()]

    if payload.notify_members and (member.allowed_user_ids or []):
        kw_note = f" ({', '.join(member.mention_keywords)})" if member.mention_keywords else ""
        note_text = (payload.reminder_note or "").strip() or (
            f"એડમિને {member.name}{kw_note} માટે નવો ખર્ચ ઉમેરવા યાદ અપાવ્યું છે."
        )
        for uid in (member.allowed_user_ids or []):
            _push_notification(
                db,
                user_id=uid,
                actor_user_id=admin_user.id,
                family_member_id=member.id,
                title=f"{member.name} · ખર્ચ ઉમેરવાની સૂચના",
                message=note_text,
                kind="add_expense_reminder",
                action_url=f"/dashboard/expenses?member={member.id}&add=1",
            )

    _write_audit(
        db,
        admin_user,
        action="member.rules_updated",
        entity_type="family_member",
        entity_id=member.id,
        entity_label=member.name,
        before_data={"mention_keywords": before_kw},
        after_data={"mention_keywords": member.mention_keywords},
    )
    db.commit()
    db.refresh(member)
    from cache_utils import entity_cache
    entity_cache.invalidate("family_members")
    entity_cache.invalidate(f"expenses_feed:{id}")
    entity_cache.invalidate("expenses_feed:bhega")
    return member


@app.post("/api/family-members/{id}/notify")
def notify_family_member_users(
    id: int,
    payload: schemas.FamilyMemberNotifyRequest,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")

    targets = payload.user_ids if payload.user_ids is not None else list(member.allowed_user_ids or [])
    targets = [int(uid) for uid in dict.fromkeys(targets)]
    if not targets:
        raise HTTPException(status_code=400, detail="No users assigned or selected to notify.")

    kw_note = f" ({', '.join(member.mention_keywords)})" if member.mention_keywords else ""
    msg = (payload.message or "").strip() or (
        f"એડમિને તમને {member.name}{kw_note} ના ખાતામાં તમારો ખર્ચ ઉમેરવા જણાવ્યું છે."
    )
    actor_label = _user_display_label(admin_user)
    for uid in targets:
        _push_notification(
            db,
            user_id=uid,
            actor_user_id=admin_user.id,
            family_member_id=member.id,
            title=f"{member.name} · ખર્ચ ઉમેરો",
            message=msg,
            kind="add_expense_reminder",
            action_url=f"/dashboard/expenses?member={member.id}&add=1",
            params={
                "type": "add_expense_reminder",
                "actor_name": actor_label,
                "member_name": member.name,
                "member_id": member.id,
                "custom_message": (payload.message or "").strip(),
            },
        )
    db.commit()
    return {"notified_count": len(targets)}


@app.delete("/api/family-members/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_family_member(
    id: int,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")
    
    db.delete(member)
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate("family_members")
    entity_cache.invalidate(f"expenses:{id}")
    entity_cache.invalidate(f"expenses_feed:{id}")
    entity_cache.invalidate("expenses_feed:bhega")
    entity_cache.invalidate("admin_overview")
    return None


# ----------------- FAMILY EXPENSE ENDPOINTS -----------------
@app.get("/api/expenses/bhega/feed", response_model=schemas.FamilyExpenseFeedResponse)
def get_bhega_expenses_feed(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    from cache_utils import entity_cache
    cache_key = "expenses_feed:bhega"
    cached = entity_cache.get(cache_key)
    if cached is not None:
        return cached

    unmatched_rows = consolidated_service.get_unmatched_cashbook_expenses(db)
    res = {
        "manual_expenses": [],
        "cashbook_expenses": unmatched_rows,
        "cashbook_accounts": ["ALL_EXPENSES"],
        "mention_keywords": [],
    }
    entity_cache.set(cache_key, res)
    return res


@app.get("/api/expenses/{family_member_id}", response_model=List[schemas.FamilyExpenseResponse])
def get_expenses_by_member(
    family_member_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    from cache_utils import entity_cache
    cache_key = f"expenses:{family_member_id}"
    cached = entity_cache.get(cache_key)
    if cached is not None:
        return cached

    # Verify member exists
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == family_member_id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")

    rows = db.query(models.FamilyExpense).filter(
        models.FamilyExpense.family_member_id == family_member_id
    ).order_by(models.FamilyExpense.date.desc(), models.FamilyExpense.id.desc()).all()
    res = [schemas.FamilyExpenseResponse.model_validate(r).model_dump() for r in rows]
    entity_cache.set(cache_key, res)
    return res


@app.get("/api/expenses/{family_member_id}/feed", response_model=schemas.FamilyExpenseFeedResponse)
def get_expenses_feed_by_member(
    family_member_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    from cache_utils import entity_cache
    cache_key = f"expenses_feed:{family_member_id}"
    cached = entity_cache.get(cache_key)
    if cached is not None:
        return cached

    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == family_member_id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")

    manual_rows = db.query(models.FamilyExpense).filter(
        models.FamilyExpense.family_member_id == family_member_id
    ).order_by(models.FamilyExpense.date.desc(), models.FamilyExpense.id.desc()).all()

    matched_rows = consolidated_service.match_member_cashbook_expenses(
        db,
        cashbook_accounts=member.cashbook_accounts or [],
        mention_keywords=member.mention_keywords or [],
    )

    res = {
        "manual_expenses": [schemas.FamilyExpenseResponse.model_validate(r).model_dump() for r in manual_rows],
        "cashbook_expenses": matched_rows,
        "cashbook_accounts": list(member.cashbook_accounts or []),
        "mention_keywords": list(member.mention_keywords or []),
    }
    entity_cache.set(cache_key, res)
    return res


@app.post("/api/expenses", response_model=schemas.FamilyExpenseResponse, status_code=status.HTTP_201_CREATED)
def create_expense(
    expense_data: schemas.FamilyExpenseCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == expense_data.family_member_id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Family member not found.")
        
    if current_user.role != "admin" and current_user.id not in (member.allowed_user_ids or []):
        raise HTTPException(status_code=403, detail="You do not have permission to add details to this family member.")
    
    new_expense = models.FamilyExpense(
        family_member_id=expense_data.family_member_id,
        amount=expense_data.amount,
        category=expense_data.category or "ઘરખર્ચ",
        description=expense_data.description,
        date=expense_data.date,
        added_by=current_user.id
    )
    db.add(new_expense)
    db.commit()
    db.refresh(new_expense)

    # Notify all active Admins + Admin-selected users (excluding submitter to avoid self-echo)
    notify_ids = _resolve_family_event_recipients(db, member, current_user.id)
    actor_label = _user_display_label(current_user)
    amt_str = _format_inr_compact_text(new_expense.amount)
    desc_note = f" — {new_expense.description}" if new_expense.description else ""
    for target_uid in notify_ids:
        _push_notification(
            db,
            user_id=target_uid,
            actor_user_id=current_user.id,
            family_member_id=member.id,
            title=f"{member.name} · નવો ખર્ચ નોંધાયો",
            message=f"{actor_label} એ {amt_str} નો ખર્ચ ઉમેર્યો{desc_note}",
            kind="expense_added",
            action_url=f"/dashboard/expenses?member={member.id}",
            params={
                "type": "expense_added",
                "actor_name": actor_label,
                "member_name": member.name,
                "member_id": member.id,
                "amount": float(new_expense.amount),
                "count": 1,
                "description": new_expense.description or "",
                "expense_id": new_expense.id,
            },
            burst_window_seconds=120,
        )
    db.commit()

    from cache_utils import entity_cache
    entity_cache.invalidate(f"expenses:{expense_data.family_member_id}")
    entity_cache.invalidate(f"expenses_feed:{expense_data.family_member_id}")
    return new_expense

@app.delete("/api/expenses/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    expense = db.query(models.FamilyExpense).filter(models.FamilyExpense.id == id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense log not found.")
    
    # Restrict deletion: Only admin or the person who added it can delete
    if current_user.role != "admin" and expense.added_by != current_user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to delete this expense log.")
    
    member_id_val = expense.family_member_id
    deleted_amount = float(expense.amount)
    deleted_desc = expense.description or ""
    member = db.query(models.FamilyMember).filter(models.FamilyMember.id == member_id_val).first()
    db.delete(expense)
    if member is not None:
        notify_ids = _resolve_family_event_recipients(db, member, current_user.id)
        actor_label = _user_display_label(current_user)
        amt_str = _format_inr_compact_text(deleted_amount)
        for target_uid in notify_ids:
            _push_notification(
                db,
                user_id=target_uid,
                actor_user_id=current_user.id,
                family_member_id=member.id,
                title=f"{member.name} · ખર્ચ દૂર કર્યો",
                message=f"{actor_label} એ {amt_str} નો ખર્ચ કાઢ્યો",
                kind="expense_deleted",
                action_url=f"/dashboard/expenses?member={member.id}",
                params={
                    "type": "expense_deleted",
                    "actor_name": actor_label,
                    "member_name": member.name,
                    "member_id": member.id,
                    "amount": deleted_amount,
                    "description": deleted_desc,
                },
            )
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate(f"expenses:{member_id_val}")
    entity_cache.invalidate(f"expenses_feed:{member_id_val}")
    return None


# ----------------- NOTIFICATION ENDPOINTS -----------------
@app.get("/api/notifications", response_model=List[schemas.NotificationResponse])
def list_notifications(
    since: Optional[str] = None,
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    safe_limit = max(1, min(limit, 200))
    from cache_utils import entity_cache
    cache_key = f"notif:{current_user.id}"
    if since is None and safe_limit == 50:
        cached = entity_cache.get(cache_key)
        if cached is not None:
            return cached
    q = db.query(models.Notification).filter(models.Notification.user_id == current_user.id)
    if since:
        s_val = since.strip()
        if s_val.isdigit():
            q = q.filter(models.Notification.id > int(s_val))
        else:
            try:
                parsed = _dt.fromisoformat(s_val.replace("Z", "+00:00"))
                if parsed.tzinfo is not None:
                    import datetime as _datetime_mod
                    parsed = parsed.astimezone(_datetime_mod.timezone.utc).replace(tzinfo=None)
                q = q.filter(models.Notification.created_at > parsed)
            except ValueError:
                pass
    rows = (
        q.order_by(models.Notification.is_read.asc(), models.Notification.created_at.desc(), models.Notification.id.desc())
        .limit(safe_limit)
        .all()
    )
    res = [schemas.NotificationResponse.model_validate(r).model_dump() for r in rows]
    if since is None and safe_limit == 50:
        entity_cache.set(cache_key, res, ttl=60.0)
    return res


@app.get("/api/notifications/unread-count", response_model=schemas.NotificationUnreadCountResponse)
def get_notification_unread_count(
    response: Response,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    unread_cnt, latest_id = (
        db.query(
            func.count(models.Notification.id),
            func.max(models.Notification.id),
        )
        .filter(
            models.Notification.user_id == current_user.id,
            models.Notification.is_read == False,  # noqa: E712
        )
        .first()
    )
    cnt = int(unread_cnt or 0)
    lid = int(latest_id) if latest_id is not None else None
    response.headers["ETag"] = f'W/"u{current_user.id}-{cnt}-{lid or 0}"'
    return schemas.NotificationUnreadCountResponse(unread_count=cnt, latest_id=lid)


@app.post("/api/notifications/{id}/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_notification_read(
    id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    notif = (
        db.query(models.Notification)
        .filter(models.Notification.id == id, models.Notification.user_id == current_user.id)
        .first()
    )
    if notif:
        notif.is_read = True
        notif.read_at = _dt.utcnow()
        db.commit()
        from cache_utils import entity_cache
        entity_cache.invalidate(f"notif:{current_user.id}")
        entity_cache.invalidate("admin_notifications")
    return None


@app.post("/api/notifications/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    db.query(models.Notification).filter(
        models.Notification.user_id == current_user.id,
        models.Notification.is_read == False,  # noqa: E712
    ).update({"is_read": True, "read_at": _dt.utcnow()})
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate(f"notif:{current_user.id}")
    entity_cache.invalidate("admin_notifications")
    return None


@app.delete("/api/notifications/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_notification(
    id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    deleted = (
        db.query(models.Notification)
        .filter(models.Notification.id == id, models.Notification.user_id == current_user.id)
        .delete(synchronize_session=False)
    )
    if deleted:
        db.commit()
        from cache_utils import entity_cache
        entity_cache.invalidate(f"notif:{current_user.id}")
        entity_cache.invalidate("admin_notifications")
    return None


@app.delete("/api/notifications")
def clear_all_notifications(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    deleted = (
        db.query(models.Notification)
        .filter(models.Notification.user_id == current_user.id)
        .delete(synchronize_session=False)
    )
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate(f"notif:{current_user.id}")
    entity_cache.invalidate("admin_notifications")
    return {"deleted": int(deleted or 0)}


@app.post("/api/devices", response_model=schemas.DeviceTokenResponse)
def register_device_token(
    payload: schemas.DeviceTokenRegister,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    clean_token = payload.token.strip()
    if not clean_token:
        raise HTTPException(status_code=400, detail="Device token cannot be empty.")
    now_utc = _dt.utcnow()
    row = db.query(models.DeviceToken).filter(models.DeviceToken.token == clean_token).first()
    if row is None:
        row = models.DeviceToken(
            user_id=current_user.id,
            token=clean_token,
            platform=payload.platform or "android",
            app_version=payload.app_version,
            last_seen_at=now_utc,
            created_at=now_utc,
        )
        db.add(row)
    else:
        row.user_id = current_user.id
        row.platform = payload.platform or row.platform
        row.app_version = payload.app_version or row.app_version
        row.last_seen_at = now_utc
    db.commit()
    db.refresh(row)
    return row


@app.delete("/api/devices/{token}", status_code=status.HTTP_204_NO_CONTENT)
def unregister_device_token(
    token: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    row = (
        db.query(models.DeviceToken)
        .filter(models.DeviceToken.token == token, models.DeviceToken.user_id == current_user.id)
        .first()
    )
    if row is not None:
        db.delete(row)
        db.commit()
    return None


@app.get("/api/notification-preferences", response_model=schemas.NotificationPreferenceResponse)
def get_notification_preferences(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    pref = db.query(models.NotificationPreference).filter(models.NotificationPreference.user_id == current_user.id).first()
    if pref is None:
        return schemas.NotificationPreferenceResponse()
    return pref


@app.put("/api/notification-preferences", response_model=schemas.NotificationPreferenceResponse)
def update_notification_preferences(
    payload: schemas.NotificationPreferencePayload,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    pref = db.query(models.NotificationPreference).filter(models.NotificationPreference.user_id == current_user.id).first()
    if pref is None:
        pref = models.NotificationPreference(user_id=current_user.id)
        db.add(pref)
    pref.expenses_enabled = payload.expenses_enabled
    pref.reminders_enabled = payload.reminders_enabled
    pref.admin_enabled = payload.admin_enabled
    pref.quiet_start_hour = payload.quiet_start_hour
    pref.quiet_end_hour = payload.quiet_end_hour
    pref.updated_at = _dt.utcnow()
    db.commit()
    db.refresh(pref)
    return pref


# ----------------- BUSINESS ENDPOINTS -----------------
@app.get("/api/businesses", response_model=List[schemas.BusinessResponse])
def get_businesses(db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    from cache_utils import entity_cache
    cached = entity_cache.get("businesses")
    if cached is not None:
        return cached
    counts_raw = (
        db.query(models.BusinessRecord.business_id, func.count(models.BusinessRecord.id))
        .group_by(models.BusinessRecord.business_id)
        .all()
    )
    count_map = {bid: int(cnt) for bid, cnt in counts_raw}
    rows = db.query(models.Business).order_by(models.Business.name).all()
    res = []
    for r in rows:
        item = schemas.BusinessResponse.model_validate(r).model_dump()
        item["records_count"] = count_map.get(r.id, 0)
        res.append(item)
    entity_cache.set("businesses", res)
    return res

@app.post("/api/businesses", response_model=schemas.BusinessResponse, status_code=status.HTTP_201_CREATED)
def create_business(
    business_data: schemas.BusinessCreate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    existing = db.query(models.Business).filter(models.Business.name == business_data.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Business name already exists.")
    
    new_biz = models.Business(
        name=business_data.name,
        description=business_data.description,
        created_by=admin_user.id,
        manager_id=business_data.manager_id
    )
    db.add(new_biz)
    db.commit()
    db.refresh(new_biz)
    _write_audit(
        db,
        admin_user,
        action="business.created",
        entity_type="business",
        entity_id=new_biz.id,
        entity_label=new_biz.name,
        after_data={"description": new_biz.description, "manager_id": new_biz.manager_id},
    )
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate("businesses")
    return new_biz

@app.patch("/api/businesses/{id}", response_model=schemas.BusinessResponse)
def update_business(
    id: int,
    payload: schemas.BusinessUpdate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    biz = db.query(models.Business).filter(models.Business.id == id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business not found.")

    before = {
        "name": biz.name,
        "description": biz.description,
        "manager_id": biz.manager_id,
        "is_archived": getattr(biz, "is_archived", False),
    }
    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Business name cannot be empty.")
        conflict = db.query(models.Business).filter(models.Business.name == clean_name, models.Business.id != id).first()
        if conflict:
            raise HTTPException(status_code=400, detail="Business name already exists.")
        biz.name = clean_name
    if payload.description is not None:
        biz.description = payload.description.strip() or None
    if payload.manager_id is not None or (payload.model_fields_set and "manager_id" in payload.model_fields_set):
        if payload.manager_id is not None:
            usr = db.query(models.User).filter(models.User.id == payload.manager_id).first()
            if not usr:
                raise HTTPException(status_code=404, detail="Operator user not found.")
        biz.manager_id = payload.manager_id
    if payload.is_archived is not None:
        biz.is_archived = payload.is_archived

    after = {
        "name": biz.name,
        "description": biz.description,
        "manager_id": biz.manager_id,
        "is_archived": biz.is_archived,
    }
    _write_audit(
        db,
        admin_user,
        action="business.archived" if after["is_archived"] != before["is_archived"] else "business.updated",
        entity_type="business",
        entity_id=biz.id,
        entity_label=biz.name,
        before_data=before,
        after_data=after,
    )
    db.commit()
    db.refresh(biz)
    rec_cnt = db.query(models.BusinessRecord).filter(models.BusinessRecord.business_id == id).count()
    from cache_utils import entity_cache
    entity_cache.invalidate("businesses")
    res = schemas.BusinessResponse.model_validate(biz).model_dump()
    res["records_count"] = rec_cnt
    return res

@app.delete("/api/businesses/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_business(
    id: int,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    biz = db.query(models.Business).filter(models.Business.id == id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business card not found.")
    
    _write_audit(
        db,
        admin_user,
        action="business.deleted",
        entity_type="business",
        entity_id=biz.id,
        entity_label=biz.name,
        before_data={"name": biz.name},
    )
    db.delete(biz)
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate("businesses")
    entity_cache.invalidate(f"biz_records:{id}")
    entity_cache.invalidate(f"biz_inv:{id}")
    return None

@app.patch("/api/businesses/{id}/manager", response_model=schemas.BusinessResponse)
def update_business_manager(
    id: int,
    manager_data: schemas.BusinessUpdateManager,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    biz = db.query(models.Business).filter(models.Business.id == id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business not found.")
    
    if manager_data.manager_id is not None:
        user = db.query(models.User).filter(models.User.id == manager_data.manager_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="Manager user not found.")
            
    biz.manager_id = manager_data.manager_id
    db.commit()
    db.refresh(biz)
    from cache_utils import entity_cache
    entity_cache.invalidate("businesses")
    entity_cache.invalidate("admin_overview")
    return biz

@app.put("/api/businesses/{id}/columns", response_model=schemas.BusinessResponse)
def update_business_columns(
    id: int,
    column_data: schemas.BusinessUpdateColumns,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    biz = db.query(models.Business).filter(models.Business.id == id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business not found.")
    
    biz.custom_columns = column_data.custom_columns
    db.commit()
    db.refresh(biz)
    from cache_utils import entity_cache
    entity_cache.invalidate("businesses")
    entity_cache.invalidate("admin_overview")
    return biz


# ----------------- BUSINESS MONTHLY RECORD ENDPOINTS -----------------
@app.get("/api/businesses/{business_id}/records", response_model=List[schemas.BusinessRecordResponse])
def get_business_records(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    from cache_utils import entity_cache
    cache_key = f"biz_records:{business_id}"
    cached = entity_cache.get(cache_key)
    if cached is not None:
        return cached

    biz = db.query(models.Business).filter(models.Business.id == business_id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business not found.")

    rows = db.query(models.BusinessRecord).filter(
        models.BusinessRecord.business_id == business_id
    ).order_by(models.BusinessRecord.date.desc()).all()
    res = [schemas.BusinessRecordResponse.model_validate(r).model_dump() for r in rows]
    entity_cache.set(cache_key, res)
    return res

@app.post("/api/business-records", response_model=schemas.BusinessRecordResponse, status_code=status.HTTP_201_CREATED)
def create_or_update_business_record(
    record_data: schemas.BusinessRecordCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    biz = db.query(models.Business).filter(models.Business.id == record_data.business_id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business not found.")
        
    if current_user.role != "admin" and biz.manager_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to add details to this business.")
    
    # Check if record for this month already exists; if so, update it. Otherwise, insert new.
    record = db.query(models.BusinessRecord).filter(
        models.BusinessRecord.business_id == record_data.business_id,
        models.BusinessRecord.date == record_data.date
    ).first()
    
    if record:
        record.cost = record_data.cost
        record.revenue = record_data.revenue
        record.expenses = record_data.expenses
        record.custom_data = record_data.custom_data
        record.added_by = current_user.id
    else:
        record = models.BusinessRecord(
            business_id=record_data.business_id,
            date=record_data.date,
            cost=record_data.cost,
            revenue=record_data.revenue,
            expenses=record_data.expenses,
            custom_data=record_data.custom_data,
            added_by=current_user.id
        )
        db.add(record)
        
    db.commit()
    db.refresh(record)
    from cache_utils import entity_cache
    entity_cache.invalidate(f"biz_records:{record_data.business_id}")
    return record

@app.put("/api/business-records/{record_id}", response_model=schemas.BusinessRecordResponse)
def update_business_record_by_id(
    record_id: int,
    record_data: schemas.BusinessRecordCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    record = db.query(models.BusinessRecord).filter(models.BusinessRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Business record not found.")

    biz = db.query(models.Business).filter(models.Business.id == record.business_id).first()
    if current_user.role != "admin" and (not biz or biz.manager_id != current_user.id):
        raise HTTPException(status_code=403, detail="You do not have permission to edit this record.")

    record.date = record_data.date
    record.cost = record_data.cost
    record.revenue = record_data.revenue
    record.expenses = record_data.expenses
    record.custom_data = record_data.custom_data
    record.added_by = current_user.id
    db.commit()
    db.refresh(record)
    from cache_utils import entity_cache
    entity_cache.invalidate(f"biz_records:{record.business_id}")
    return record


@app.delete("/api/business-records/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_business_record(
    record_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    record = db.query(models.BusinessRecord).filter(models.BusinessRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Business record not found.")
        
    biz = db.query(models.Business).filter(models.Business.id == record.business_id).first()
    if current_user.role != "admin" and (not biz or biz.manager_id != current_user.id):
        raise HTTPException(status_code=403, detail="You do not have permission to delete this record.")
        
    biz_id_val = record.business_id
    db.delete(record)
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate(f"biz_records:{biz_id_val}")
    return None

# ----------------- BUSINESS INVESTMENT ENDPOINTS -----------------
@app.get("/api/businesses/{business_id}/investments", response_model=List[schemas.BusinessInvestmentResponse])
def get_business_investments(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    from cache_utils import entity_cache
    cache_key = f"biz_inv:{business_id}"
    cached = entity_cache.get(cache_key)
    if cached is not None:
        return cached

    biz = db.query(models.Business).filter(models.Business.id == business_id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business not found.")

    rows = db.query(models.BusinessInvestment).filter(
        models.BusinessInvestment.business_id == business_id
    ).order_by(models.BusinessInvestment.date.desc()).all()
    res = [schemas.BusinessInvestmentResponse.model_validate(r).model_dump() for r in rows]
    entity_cache.set(cache_key, res)
    return res

@app.post("/api/business-investments", response_model=schemas.BusinessInvestmentResponse, status_code=status.HTTP_201_CREATED)
def create_business_investment(
    inv_data: schemas.BusinessInvestmentCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    biz = db.query(models.Business).filter(models.Business.id == inv_data.business_id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business not found.")
        
    if current_user.role != "admin" and biz.manager_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to add details to this business.")
    
    inv = models.BusinessInvestment(
        business_id=inv_data.business_id,
        person_name=inv_data.person_name,
        date=inv_data.date,
        amount=inv_data.amount,
        type=inv_data.type,
        added_by=current_user.id
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    from cache_utils import entity_cache
    entity_cache.invalidate(f"biz_inv:{inv_data.business_id}")
    return inv

@app.delete("/api/business-investments/{investment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_business_investment(
    investment_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    inv = db.query(models.BusinessInvestment).filter(models.BusinessInvestment.id == investment_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investment record not found.")
        
    biz = db.query(models.Business).filter(models.Business.id == inv.business_id).first()
    if current_user.role != "admin" and (not biz or biz.manager_id != current_user.id):
        raise HTTPException(status_code=403, detail="You do not have permission to delete this record.")
        
    biz_id_val = inv.business_id
    db.delete(inv)
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate(f"biz_inv:{biz_id_val}")
    return None


# ----------------- CONSOLIDATED MASTER LEDGER ENDPOINTS (બધા નો મિક્સ હિસાબ) -----------------
@app.post("/api/consolidated/upload", response_model=schemas.ConsolidatedUploadResponse)
async def upload_consolidated_csv(
    file: UploadFile = File(...),
    type_file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    """
    Authorized Dual CSV Upload (Admins or Admin-selected users):
    1. type_file (optional): Account Names and Types (type.csv)
    2. file (required): Transaction entries and splits (1711.csv)
    """
    if current_user.role != "admin" and not bool(getattr(current_user, "can_upload_csv", False)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access forbidden. CSV upload permission required."
        )
    content = await file.read()
    type_content = await type_file.read() if type_file else None
    result = consolidated_service.process_consolidated_csv(
        file_bytes=content,
        db=db,
        type_file_bytes=type_content,
        user_id=current_user.id,
        filename=file.filename
    )
    new_cnt = int(result.get("new_transactions_added", 0) or 0)
    if new_cnt > 0:
        admins = db.query(models.User).filter(models.User.role == "admin", models.User.is_active == True).all()  # noqa: E712
        actor_label = _user_display_label(current_user)
        fname = file.filename or "consolidated.csv"
        for adm in admins:
            if adm.id == current_user.id:
                continue
            _push_notification(
                db,
                user_id=adm.id,
                actor_user_id=current_user.id,
                title=f"કેશબુક CSV અપલોડ પૂર્ણ ({new_cnt})",
                message=f"{actor_label} એ {fname} માંથી {new_cnt} નવી એન્ટ્રી ઉમેરી.",
                kind="csv_upload_finished",
                action_url="/dashboard/consolidated",
                params={
                    "type": "csv_upload_finished",
                    "actor_name": actor_label,
                    "filename": fname,
                    "count": new_cnt,
                },
            )
    _write_audit(
        db,
        current_user,
        action="cashbook.csv_uploaded",
        entity_type="cashbook",
        entity_label=file.filename or "consolidated.csv",
        after_data={
            "new_transactions_added": new_cnt,
            "date_min": result.get("date_min"),
            "date_max": result.get("date_max"),
        },
    )
    db.commit()
    return result

@app.get("/api/consolidated/transactions", response_model=List[schemas.ConsolidatedTransactionResponse])
def get_consolidated_transactions(
    financial_year: Optional[str] = None,
    month: Optional[str] = None,
    primary_account: Optional[str] = None,
    business_stream: Optional[str] = None,
    flow_type: Optional[str] = None,
    category_group: Optional[str] = None,
    search: Optional[str] = None,
    tx_type: Optional[str] = None,
    skip: int = 0,
    limit: int = 15,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    from cache_utils import consolidated_cache
    tx_cache_key = f"tx_list:{financial_year}:{month}:{primary_account}:{business_stream}:{flow_type}:{category_group}:{search}:{tx_type}:{skip}:{limit}"
    cached_txs = consolidated_cache.get(tx_cache_key)
    if cached_txs is not None:
        return cached_txs

    from sqlalchemy.orm import selectinload
    query = db.query(models.ConsolidatedTransaction).options(selectinload(models.ConsolidatedTransaction.splits))

    if financial_year and financial_year != "all":
        query = query.filter(models.ConsolidatedTransaction.financial_year == financial_year)

    if month and month != "all":
        try:
            yr, mo = [int(x) for x in month.split("-")]
            query = query.filter(
                func.extract("year", models.ConsolidatedTransaction.date) == yr,
                func.extract("month", models.ConsolidatedTransaction.date) == mo
            )
        except Exception:
            pass

    if primary_account and primary_account != "all":
        prefix = f"{primary_account}:"
        query = query.filter(
            (models.ConsolidatedTransaction.primary_account == primary_account) |
            (models.ConsolidatedTransaction.primary_account.startswith(prefix)) |
            (models.ConsolidatedTransaction.splits.any(
                (models.ConsolidatedSplit.account_name == primary_account) |
                (models.ConsolidatedSplit.account_name.startswith(prefix))
            ))
        )

    if business_stream and business_stream != "all":
        query = query.filter(models.ConsolidatedTransaction.business_stream == business_stream)

    if flow_type == "income" or tx_type == "inflow":
        query = query.filter(models.ConsolidatedTransaction.inflow > 0)
    elif flow_type == "expense" or tx_type == "outflow":
        query = query.filter(models.ConsolidatedTransaction.outflow > 0)
    elif tx_type == "journal":
        query = query.filter(models.ConsolidatedTransaction.is_journal == True)

    if category_group and category_group != "all":
        query = query.filter(models.ConsolidatedTransaction.category_group == category_group)

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            (models.ConsolidatedTransaction.description.ilike(term)) |
            (models.ConsolidatedTransaction.notes.ilike(term)) |
            (models.ConsolidatedTransaction.primary_account.ilike(term)) |
            (models.ConsolidatedTransaction.business_stream.ilike(term))
        )

    rows = query.order_by(models.ConsolidatedTransaction.date.desc(), models.ConsolidatedTransaction.id.desc()).offset(skip).limit(limit).all()
    res = [schemas.ConsolidatedTransactionResponse.model_validate(r).model_dump() for r in rows]
    consolidated_cache.set(tx_cache_key, res)
    return res

@app.get("/api/consolidated/summary", response_model=schemas.ConsolidatedSummaryResponse)
def get_consolidated_summary(
    financial_year: Optional[str] = None,
    month: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    primary_account: Optional[str] = None,
    business_stream: Optional[str] = None,
    flow_type: Optional[str] = None,
    category_group: Optional[str] = None,
    search: Optional[str] = None,
    tx_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    from cache_utils import consolidated_cache
    import datetime as dt_mod

    cache_key = f"summary:{financial_year}:{month}:{start_date}:{end_date}:{primary_account}:{business_stream}:{flow_type}:{category_group}:{search}:{tx_type}"
    cached_summary = consolidated_cache.get(cache_key)
    if cached_summary is not None:
        return cached_summary

    start_d = None
    end_d = None
    if start_date and start_date.strip():
        try:
            start_d = dt_mod.datetime.strptime(start_date.strip(), "%Y-%m-%d").date()
        except ValueError:
            pass
    if end_date and end_date.strip():
        try:
            end_d = dt_mod.datetime.strptime(end_date.strip(), "%Y-%m-%d").date()
        except ValueError:
            pass

    meta = consolidated_cache.get("summary_meta")
    if meta is None:
        consolidated_service.ensure_accounts_synced(db)

        tx_meta_rows = db.query(
            models.ConsolidatedTransaction.date,
            models.ConsolidatedTransaction.financial_year,
            models.ConsolidatedTransaction.category_group,
            models.ConsolidatedTransaction.business_stream,
            models.ConsolidatedTransaction.primary_account,
        ).all()
        split_accs = {
            s[0]
            for s in db.query(distinct(models.ConsolidatedSplit.account_name)).all()
            if s[0]
        }

        years_set = {r[1] for r in tx_meta_rows if r[1]}
        cats_set = {r[2] for r in tx_meta_rows if r[2]}
        streams_set = {r[3] for r in tx_meta_rows if r[3]}
        prim_accs = {r[4] for r in tx_meta_rows if r[4]}
        all_dates = sorted({r[0] for r in tx_meta_rows if r[0]}, reverse=True)

        month_set = []
        seen_m = set()
        for d in all_dates:
            m_str = d.strftime("%Y-%m")
            if m_str not in seen_m:
                seen_m.add(m_str)
                month_set.append(m_str)

        meta = {
            "all_years": sorted(years_set, reverse=True),
            "month_set": month_set,
            "all_cats": sorted(cats_set),
            "all_streams": sorted(streams_set),
            "all_accounts": sorted(list(prim_accs | split_accs)),
        }
        consolidated_cache.set("summary_meta", meta)

    kpi_cache_key = f"summary_kpi:{start_d or 'all'}:{end_d or 'all'}"
    kpi = consolidated_cache.get(kpi_cache_key)
    if kpi is None:
        from sqlalchemy import case
        split_agg_q = (
            db.query(
                models.ConsolidatedAccount.root_type,
                models.ConsolidatedAccount.is_active,
                case((models.ConsolidatedSplit.account_name == "Cashbook", 1), else_=0),
                func.coalesce(func.sum(models.ConsolidatedSplit.amount), 0.0),
            )
            .outerjoin(
                models.ConsolidatedAccount,
                models.ConsolidatedSplit.account_name == models.ConsolidatedAccount.full_name,
            )
        )
        if start_d or end_d:
            split_agg_q = split_agg_q.join(
                models.ConsolidatedTransaction,
                models.ConsolidatedSplit.transaction_id == models.ConsolidatedTransaction.id,
            )
            if start_d:
                split_agg_q = split_agg_q.filter(models.ConsolidatedTransaction.date >= start_d)
            if end_d:
                split_agg_q = split_agg_q.filter(models.ConsolidatedTransaction.date <= end_d)

        grouped_rows = split_agg_q.group_by(
            models.ConsolidatedAccount.root_type,
            models.ConsolidatedAccount.is_active,
            case((models.ConsolidatedSplit.account_name == "Cashbook", 1), else_=0),
        ).all()

        cb_raw = 0.0
        tb_diff_raw = 0.0
        root_sums: dict = {}
        for r_type, r_active, is_cb, amt_sum in grouped_rows:
            val = float(amt_sum or 0.0)
            tb_diff_raw += val
            if is_cb:
                cb_raw += val
            if r_active is True and r_type:
                root_sums[r_type] = root_sums.get(r_type, 0.0) + val

        cb_sum = round(cb_raw, 2)
        tot_asset = round(
            float((root_sums.get('ASSET') or 0.0) + (root_sums.get('CASH') or 0.0) + (root_sums.get('BANK') or 0.0)),
            2,
        )
        tot_liab = round(abs(float(root_sums.get('LIABILITY') or 0.0)), 2)
        tot_diff = round(tot_asset - tot_liab, 2)
        tb_diff_paise = int(round(tb_diff_raw * 100))

        kpi = {
            "cb_sum": cb_sum,
            "tot_asset": tot_asset,
            "tot_liab": tot_liab,
            "tot_diff": tot_diff,
            "tb_reconciled": tb_diff_paise == 0,
            "tb_diff": tb_diff_paise / 100.0,
        }
        consolidated_cache.set(kpi_cache_key, kpi)

    query = db.query(models.ConsolidatedTransaction)
    if start_d:
        query = query.filter(models.ConsolidatedTransaction.date >= start_d)
    if end_d:
        query = query.filter(models.ConsolidatedTransaction.date <= end_d)
    if financial_year and financial_year != "all":
        query = query.filter(models.ConsolidatedTransaction.financial_year == financial_year)

    if month and month != "all":
        try:
            yr, mo = [int(x) for x in month.split("-")]
            query = query.filter(
                func.extract("year", models.ConsolidatedTransaction.date) == yr,
                func.extract("month", models.ConsolidatedTransaction.date) == mo
            )
        except Exception:
            pass

    if primary_account and primary_account != "all":
        prefix = f"{primary_account}:"
        query = query.filter(
            (models.ConsolidatedTransaction.primary_account == primary_account) |
            (models.ConsolidatedTransaction.primary_account.startswith(prefix)) |
            (models.ConsolidatedTransaction.splits.any(
                (models.ConsolidatedSplit.account_name == primary_account) |
                (models.ConsolidatedSplit.account_name.startswith(prefix))
            ))
        )

    if business_stream and business_stream != "all":
        query = query.filter(models.ConsolidatedTransaction.business_stream == business_stream)

    if flow_type == "income" or tx_type == "inflow":
        query = query.filter(models.ConsolidatedTransaction.inflow > 0)
    elif flow_type == "expense" or tx_type == "outflow":
        query = query.filter(models.ConsolidatedTransaction.outflow > 0)
    elif tx_type == "journal":
        query = query.filter(models.ConsolidatedTransaction.is_journal == True)

    if category_group and category_group != "all":
        query = query.filter(models.ConsolidatedTransaction.category_group == category_group)

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            (models.ConsolidatedTransaction.description.ilike(term)) |
            (models.ConsolidatedTransaction.notes.ilike(term)) |
            (models.ConsolidatedTransaction.primary_account.ilike(term)) |
            (models.ConsolidatedTransaction.business_stream.ilike(term))
        )

    agg = query.with_entities(
        func.coalesce(func.sum(models.ConsolidatedTransaction.inflow), 0.0),
        func.coalesce(func.sum(models.ConsolidatedTransaction.outflow), 0.0),
        func.count(models.ConsolidatedTransaction.id)
    ).first()

    p_inflow = float(agg[0]) if agg else 0.0
    p_outflow = float(agg[1]) if agg else 0.0
    total_count = int(agg[2]) if agg else 0
    p_net = p_inflow - p_outflow

    result = {
        "net_cash_balance": kpi["cb_sum"],
        "period_inflow": float(p_inflow),
        "period_outflow": float(p_outflow),
        "net_change": float(p_net),
        "total_count": total_count,
        "total_asset": kpi["tot_asset"],
        "total_liability": kpi["tot_liab"],
        "asset_liability_diff": kpi["tot_diff"],
        "trial_balance_reconciled": kpi["tb_reconciled"],
        "trial_balance_diff": kpi["tb_diff"],
        "available_years": meta["all_years"],
        "available_months": meta["month_set"],
        "available_categories": meta["all_cats"],
        "available_streams": meta["all_streams"],
        "available_accounts": meta["all_accounts"],
    }
    consolidated_cache.set(cache_key, result)
    return result

@app.get("/api/consolidated/accounts-tree")
def get_consolidated_accounts_tree(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_accounts_tree_data(
        db, start_date_str=start_date, end_date_str=end_date
    )

@app.get("/api/consolidated/balance-sheet")
def get_consolidated_balance_sheet(
    as_of_date: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_balance_sheet_data(
        db, as_of_date_str=as_of_date, start_date_str=start_date, end_date_str=end_date
    )

@app.get("/api/consolidated/income-statement")
def get_consolidated_income_statement(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_income_statement_data(db, start_date_str=start_date, end_date_str=end_date)

@app.get("/api/consolidated/account-statement")
def get_consolidated_account_statement(
    account: str,
    limit: Optional[int] = None,
    offset: int = 0,
    search: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_account_statement_data(
        db,
        account_name=account,
        limit=limit,
        offset=offset,
        search=search,
        start_date_str=start_date,
        end_date_str=end_date,
    )

@app.delete("/api/consolidated/transactions/{tx_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_consolidated_transaction(
    tx_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="માત્ર એડમિન જ વ્યવહાર કાઢી શકે છે.")
    tx = db.query(models.ConsolidatedTransaction).filter(models.ConsolidatedTransaction.id == tx_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="વ્યવહાર મળ્યો નથી.")
    db.delete(tx)
    db.commit()
    consolidated_service.invalidate_consolidated_cache()
    return None

@app.delete("/api/consolidated/reset", status_code=status.HTTP_200_OK)
def reset_all_consolidated(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="માત્ર એડમિન જ તમામ હિસાબ સાફ કરી શકે છે.")
    deleted_splits = db.query(models.ConsolidatedSplit).delete()
    deleted_txs = db.query(models.ConsolidatedTransaction).delete()
    db.commit()
    consolidated_service.invalidate_consolidated_cache()
    return {"message": f"તમામ {deleted_txs} વ્યવહારો સફળતાપૂર્વક સાફ કરવામાં આવ્યા."}


# ----------------- DYNAMIC ACCOUNTS REGISTRY -----------------
class UpdateAccountMetadataPayload(BaseModel):
    gujarati_name: Optional[str] = None
    business_stream: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None

@app.get("/api/consolidated/accounts")
def get_consolidated_accounts_list(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_all_registered_accounts(db)

@app.put("/api/consolidated/accounts/{account_id}")
def update_consolidated_account(
    account_id: int,
    payload: UpdateAccountMetadataPayload,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    try:
        updated = consolidated_service.update_account_metadata(
            db,
            account_id=account_id,
            gujarati_name=payload.gujarati_name,
            business_stream=payload.business_stream,
            display_order=payload.display_order,
            is_active=payload.is_active
        )
        _write_audit(
            db,
            admin_user,
            action="cashbook.account_updated",
            entity_type="consolidated_account",
            entity_id=account_id,
            entity_label=updated.get("full_name"),
            after_data={"gujarati_name": updated.get("gujarati_name"), "business_stream": updated.get("business_stream")},
        )
        db.commit()
        return updated
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

@app.post("/api/consolidated/sync-accounts")
def sync_accounts_endpoint(
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin)
):
    added = consolidated_service.sync_consolidated_accounts(db)
    _write_audit(
        db,
        admin_user,
        action="cashbook.accounts_synced",
        entity_type="cashbook",
        entity_label="Master Cashbook Accounts",
        after_data={"added_count": added},
    )
    db.commit()
    consolidated_service.invalidate_consolidated_cache()
    return {"message": f"{added} નવા ખાતાઓ સફળતાપૂર્વક સિન્ક થયા.", "added_count": added}


def _count_fy_entries(db: Session, start_d, end_d) -> int:
    biz_cnt = db.query(models.BusinessRecord).filter(
        models.BusinessRecord.date >= start_d,
        models.BusinessRecord.date <= end_d,
    ).count()
    fam_cnt = db.query(models.FamilyExpense).filter(
        models.FamilyExpense.date >= start_d,
        models.FamilyExpense.date <= end_d,
    ).count()
    cb_cnt = db.query(models.ConsolidatedTransaction).filter(
        models.ConsolidatedTransaction.date >= start_d,
        models.ConsolidatedTransaction.date <= end_d,
    ).count()
    return int(biz_cnt + fam_cnt + cb_cnt)


# ----------------- FINANCIAL YEARS REGISTRY (ADMIN CONFIGURABLE) -----------------
@app.get("/api/financial-years", response_model=List[schemas.FinancialYearResponse])
def get_financial_years(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user),
):
    from cache_utils import entity_cache
    cached = entity_cache.get("financial_years")
    if cached is not None:
        return cached

    rows = (
        db.query(models.FinancialYear)
        .order_by(
            models.FinancialYear.start_date.desc(),
            models.FinancialYear.end_date.desc(),
            models.FinancialYear.id.desc(),
        )
        .all()
    )
    date_counts: list = []
    if rows:
        from sqlalchemy import union_all
        min_d = min(r.start_date for r in rows)
        max_d = max(r.end_date for r in rows)
        q_biz = (
            db.query(models.BusinessRecord.date.label("d"), func.count(models.BusinessRecord.id).label("c"))
            .filter(models.BusinessRecord.date >= min_d, models.BusinessRecord.date <= max_d)
            .group_by(models.BusinessRecord.date)
        )
        q_fam = (
            db.query(models.FamilyExpense.date.label("d"), func.count(models.FamilyExpense.id).label("c"))
            .filter(models.FamilyExpense.date >= min_d, models.FamilyExpense.date <= max_d)
            .group_by(models.FamilyExpense.date)
        )
        q_cb = (
            db.query(models.ConsolidatedTransaction.date.label("d"), func.count(models.ConsolidatedTransaction.id).label("c"))
            .filter(models.ConsolidatedTransaction.date >= min_d, models.ConsolidatedTransaction.date <= max_d)
            .group_by(models.ConsolidatedTransaction.date)
        )
        combined = union_all(q_biz, q_fam, q_cb).alias("fy_date_counts")
        date_counts = db.query(combined.c.d, func.sum(combined.c.c)).group_by(combined.c.d).all()

    res = []
    for r in rows:
        item = schemas.FinancialYearResponse.model_validate(r).model_dump()
        item["entries_count"] = int(sum(int(cnt or 0) for dt, cnt in date_counts if r.start_date <= dt <= r.end_date))
        res.append(item)
    entity_cache.set("financial_years", res)
    return res


@app.post("/api/financial-years", response_model=schemas.FinancialYearResponse, status_code=status.HTTP_201_CREATED)
def create_financial_year(
    payload: schemas.FinancialYearCreate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    clean_label = payload.label.strip()
    if not clean_label:
        raise HTTPException(status_code=400, detail="Financial year label is required.")
    if payload.end_date < payload.start_date:
        raise HTTPException(status_code=400, detail="End date must be on or after the start date.")

    existing = db.query(models.FinancialYear).filter(models.FinancialYear.label == clean_label).first()
    if existing:
        raise HTTPException(status_code=400, detail="Financial year label already exists.")

    overlap = db.query(models.FinancialYear).filter(
        models.FinancialYear.start_date <= payload.end_date,
        models.FinancialYear.end_date >= payload.start_date,
    ).first()
    if overlap:
        raise HTTPException(
            status_code=400,
            detail=f"Date range overlaps with existing financial year '{overlap.label}'.",
        )

    fy = models.FinancialYear(
        label=clean_label,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )
    db.add(fy)
    db.commit()
    db.refresh(fy)
    _write_audit(
        db,
        admin_user,
        action="fy.created",
        entity_type="financial_year",
        entity_id=fy.id,
        entity_label=fy.label,
        after_data={"start_date": str(fy.start_date), "end_date": str(fy.end_date)},
    )
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate("financial_years")
    res = schemas.FinancialYearResponse.model_validate(fy).model_dump()
    res["entries_count"] = _count_fy_entries(db, fy.start_date, fy.end_date)
    return res


@app.put("/api/financial-years/{id}", response_model=schemas.FinancialYearResponse)
def update_financial_year(
    id: int,
    payload: schemas.FinancialYearCreate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    fy = db.query(models.FinancialYear).filter(models.FinancialYear.id == id).first()
    if not fy:
        raise HTTPException(status_code=404, detail="Financial year not found.")

    clean_label = payload.label.strip()
    if not clean_label:
        raise HTTPException(status_code=400, detail="Financial year label is required.")
    if payload.end_date < payload.start_date:
        raise HTTPException(status_code=400, detail="End date must be on or after the start date.")

    conflict = (
        db.query(models.FinancialYear)
        .filter(models.FinancialYear.label == clean_label, models.FinancialYear.id != id)
        .first()
    )
    if conflict:
        raise HTTPException(status_code=400, detail="Financial year label already exists.")

    overlap = db.query(models.FinancialYear).filter(
        models.FinancialYear.id != id,
        models.FinancialYear.start_date <= payload.end_date,
        models.FinancialYear.end_date >= payload.start_date,
    ).first()
    if overlap:
        raise HTTPException(
            status_code=400,
            detail=f"Date range overlaps with existing financial year '{overlap.label}'.",
        )

    before = {"label": fy.label, "start_date": str(fy.start_date), "end_date": str(fy.end_date)}
    fy.label = clean_label
    fy.start_date = payload.start_date
    fy.end_date = payload.end_date
    _write_audit(
        db,
        admin_user,
        action="fy.updated",
        entity_type="financial_year",
        entity_id=fy.id,
        entity_label=fy.label,
        before_data=before,
        after_data={"label": fy.label, "start_date": str(fy.start_date), "end_date": str(fy.end_date)},
    )
    db.commit()
    db.refresh(fy)
    from cache_utils import entity_cache
    entity_cache.invalidate("financial_years")
    res = schemas.FinancialYearResponse.model_validate(fy).model_dump()
    res["entries_count"] = _count_fy_entries(db, fy.start_date, fy.end_date)
    return res


@app.patch("/api/financial-years/{id}/lock", response_model=schemas.FinancialYearResponse)
def lock_financial_year(
    id: int,
    payload: schemas.FinancialYearLockPayload,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    fy = db.query(models.FinancialYear).filter(models.FinancialYear.id == id).first()
    if not fy:
        raise HTTPException(status_code=404, detail="Financial year not found.")
    fy.is_locked = payload.is_locked
    _write_audit(
        db,
        admin_user,
        action="fy.locked" if fy.is_locked else "fy.unlocked",
        entity_type="financial_year",
        entity_id=fy.id,
        entity_label=fy.label,
        after_data={"is_locked": fy.is_locked},
    )
    db.commit()
    db.refresh(fy)
    from cache_utils import entity_cache
    entity_cache.invalidate("financial_years")
    res = schemas.FinancialYearResponse.model_validate(fy).model_dump()
    res["entries_count"] = _count_fy_entries(db, fy.start_date, fy.end_date)
    return res


@app.post("/api/financial-years/{id}/default", response_model=schemas.FinancialYearResponse)
def set_default_financial_year(
    id: int,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    fy = db.query(models.FinancialYear).filter(models.FinancialYear.id == id).first()
    if not fy:
        raise HTTPException(status_code=404, detail="Financial year not found.")
    db.query(models.FinancialYear).update({"is_default": False})
    fy.is_default = True
    _write_audit(
        db,
        admin_user,
        action="fy.set_default",
        entity_type="financial_year",
        entity_id=fy.id,
        entity_label=fy.label,
    )
    db.commit()
    db.refresh(fy)
    from cache_utils import entity_cache
    entity_cache.invalidate("financial_years")
    res = schemas.FinancialYearResponse.model_validate(fy).model_dump()
    res["entries_count"] = _count_fy_entries(db, fy.start_date, fy.end_date)
    return res


@app.delete("/api/financial-years/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_financial_year(
    id: int,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    fy = db.query(models.FinancialYear).filter(models.FinancialYear.id == id).first()
    if not fy:
        raise HTTPException(status_code=404, detail="Financial year not found.")

    cnt = _count_fy_entries(db, fy.start_date, fy.end_date)
    if cnt > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete '{fy.label}' because {cnt} ledger entries fall in its period. Lock it instead.",
        )

    _write_audit(
        db,
        admin_user,
        action="fy.deleted",
        entity_type="financial_year",
        entity_id=fy.id,
        entity_label=fy.label,
        before_data={"start_date": str(fy.start_date), "end_date": str(fy.end_date)},
    )
    db.delete(fy)
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate("financial_years")
    return None


# ----------------- ADMIN CONSOLE ENDPOINTS -----------------
@app.get("/api/admin/overview")
def admin_overview(
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    from cache_utils import entity_cache
    cached = entity_cache.get("admin_overview")
    if cached is not None:
        return cached

    today = schemas.ist_today()
    members = db.query(models.FamilyMember.id, models.FamilyMember.name, models.FamilyMember.allowed_user_ids).all()
    businesses = db.query(models.Business.id, models.Business.name, models.Business.manager_id, models.Business.is_archived).all()
    users = db.query(models.User.id, models.User.is_active).all()
    fys = db.query(
        models.FinancialYear.label,
        models.FinancialYear.start_date,
        models.FinancialYear.end_date,
    ).order_by(models.FinancialYear.start_date.desc()).all()

    active_users = [u for u in users if u.is_active]
    active_businesses = [b for b in businesses if not b.is_archived]
    current_fy = next((f for f in fys if f.start_date <= today <= f.end_date), fys[0] if fys else None)

    members_without_login = [{"id": m.id, "name": m.name} for m in members if not (m.allowed_user_ids or [])]
    businesses_without_operator = [{"id": b.id, "name": b.name} for b in active_businesses if not b.manager_id]
    unmatched_count = len(consolidated_service.get_unmatched_cashbook_expenses(db))

    recent_audits = (
        db.query(models.AuditLog)
        .order_by(models.AuditLog.created_at.desc(), models.AuditLog.id.desc())
        .limit(8)
        .all()
    )
    res = {
        "counts": {
            "family_members": len(members),
            "businesses": len(active_businesses),
            "active_users": len(active_users),
            "total_users": len(users),
            "current_fy": current_fy.label if current_fy else "—",
        },
        "needs_attention": {
            "members_without_login": members_without_login,
            "businesses_without_operator": businesses_without_operator,
            "unmatched_cashbook_count": unmatched_count,
        },
        "recent_activity": [schemas.AuditLogResponse.model_validate(a).model_dump() for a in recent_audits],
    }
    entity_cache.set("admin_overview", res)
    return res


@app.post("/api/admin/keyword-preview")
def preview_member_keywords(
    payload: schemas.KeywordPreviewRequest,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    cleaned = [k.strip() for k in (payload.keywords or []) if k and k.strip()]
    matches = consolidated_service.match_member_cashbook_expenses(
        db,
        cashbook_accounts=["ALL_EXPENSES"],
        mention_keywords=cleaned,
    )
    total_paise = sum(int(round((m.get("amount") or 0) * 100)) for m in matches)

    # Check conflicts with other members and short/common word warnings
    other_members = db.query(models.FamilyMember).all()
    conflicts = []
    seen_kw = {k.lower(): k for k in cleaned}
    for m in other_members:
        if payload.exclude_member_id and m.id == payload.exclude_member_id:
            continue
        for okw in (m.mention_keywords or []):
            if okw.strip().lower() in seen_kw:
                conflicts.append({"keyword": seen_kw[okw.strip().lower()], "member_id": m.id, "member_name": m.name})

    common_words = {"to", "by", "in", "on", "of", "for", "rs", "cash", "bank", "upi", "pay"}
    warnings = []
    for k in cleaned:
        if len(k) < 2:
            warnings.append(f"'{k}' is very short and may over-match unrelated entries.")
        elif k.lower() in common_words:
            warnings.append(f"'{k}' is a very common word.")

    return {
        "match_count": len(matches),
        "total_amount": total_paise / 100.0,
        "matches": matches[:50],
        "conflicts": conflicts,
        "warnings": warnings,
    }


@app.post("/api/admin/users", response_model=schemas.UserResponse, status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: schemas.UserCreate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    clean_username = payload.username.strip()
    if not clean_username or not payload.password:
        raise HTTPException(status_code=400, detail="Username and password are required.")
    if db.query(models.User).filter(models.User.username == clean_username).first():
        raise HTTPException(status_code=400, detail="Username is already registered.")
    role_val = "admin" if payload.role == "admin" else "member"
    user = models.User(
        username=clean_username,
        display_name=(payload.display_name or "").strip() or None,
        hashed_password=auth.get_password_hash(payload.password),
        role=role_val,
        is_active=True,
        can_upload_csv=bool(payload.can_upload_csv),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    if payload.linked_member_id:
        mem = db.query(models.FamilyMember).filter(models.FamilyMember.id == payload.linked_member_id).first()
        if mem:
            ids = list(mem.allowed_user_ids or [])
            if user.id not in ids:
                mem.allowed_user_ids = [*ids, user.id]

    _write_audit(
        db,
        admin_user,
        action="user.created",
        entity_type="user",
        entity_id=user.id,
        entity_label=user.username,
        after_data={"role": user.role, "display_name": user.display_name},
    )
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate("users")
    entity_cache.invalidate("family_members")
    return user


def _active_admin_count(db: Session) -> int:
    return db.query(models.User).filter(models.User.role == "admin", models.User.is_active == True).count()  # noqa: E712


@app.patch("/api/admin/users/{id}", response_model=schemas.UserResponse)
def admin_update_user(
    id: int,
    payload: schemas.UserAdminUpdate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    target = db.query(models.User).filter(models.User.id == id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    before = {
        "display_name": target.display_name,
        "role": target.role,
        "is_active": target.is_active,
        "can_upload_csv": bool(getattr(target, "can_upload_csv", False)),
    }
    was_active_admin = target.role == "admin" and getattr(target, "is_active", True)
    next_role = payload.role if payload.role in ("admin", "member") else target.role
    next_active = payload.is_active if payload.is_active is not None else getattr(target, "is_active", True)

    if was_active_admin and (next_role != "admin" or not next_active):
        if _active_admin_count(db) <= 1:
            raise HTTPException(
                status_code=400,
                detail="Cannot demote or disable the last remaining active admin.",
            )

    if payload.display_name is not None:
        target.display_name = payload.display_name.strip() or None
    target.role = next_role
    target.is_active = next_active
    if payload.can_upload_csv is not None:
        target.can_upload_csv = bool(payload.can_upload_csv)
    if payload.password and payload.password.strip():
        target.hashed_password = auth.get_password_hash(payload.password.strip())

    if payload.linked_member_id is not None:
        # Link to chosen family member cleanly
        all_members = db.query(models.FamilyMember).all()
        for mem in all_members:
            cur = list(mem.allowed_user_ids or [])
            if mem.id == payload.linked_member_id and target.id not in cur:
                mem.allowed_user_ids = [*cur, target.id]

    after = {
        "display_name": target.display_name,
        "role": target.role,
        "is_active": target.is_active,
        "can_upload_csv": bool(getattr(target, "can_upload_csv", False)),
        "password_reset": bool(payload.password and payload.password.strip()),
    }
    _write_audit(
        db,
        admin_user,
        action="user.updated",
        entity_type="user",
        entity_id=target.id,
        entity_label=target.username,
        before_data=before,
        after_data=after,
    )
    db.commit()
    db.refresh(target)
    auth.invalidate_user_cache(target.username)
    from cache_utils import entity_cache
    entity_cache.invalidate("users")
    entity_cache.invalidate("family_members")
    return target


@app.delete("/api/admin/users/{id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_user(
    id: int,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    target = db.query(models.User).filter(models.User.id == id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == admin_user.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account while signed in.")
    if target.role == "admin" and getattr(target, "is_active", True) and _active_admin_count(db) <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last remaining active admin.")

    _write_audit(
        db,
        admin_user,
        action="user.deleted",
        entity_type="user",
        entity_id=target.id,
        entity_label=target.username,
        before_data={"username": target.username, "role": target.role},
    )
    uname = target.username
    db.delete(target)
    db.commit()
    auth.invalidate_user_cache(uname)
    from cache_utils import entity_cache
    entity_cache.invalidate("users")
    return None


@app.get("/api/admin/audit-logs", response_model=List[schemas.AuditLogResponse])
def list_audit_logs(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    actor_user_id: Optional[int] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    from cache_utils import entity_cache
    cache_key = f"audit_logs:{start_date}:{end_date}:{actor_user_id}:{limit}"
    cached = entity_cache.get(cache_key)
    if cached is not None:
        return cached

    import datetime as dt_mod
    ist_offset = dt_mod.timedelta(hours=5, minutes=30)
    q = db.query(models.AuditLog)
    if actor_user_id:
        q = q.filter(models.AuditLog.actor_user_id == actor_user_id)
    if start_date:
        try:
            sd = dt_mod.datetime.strptime(start_date, "%Y-%m-%d") - ist_offset
            q = q.filter(models.AuditLog.created_at >= sd)
        except ValueError:
            pass
    if end_date:
        try:
            ed = dt_mod.datetime.strptime(end_date, "%Y-%m-%d") + dt_mod.timedelta(days=1) - ist_offset
            q = q.filter(models.AuditLog.created_at < ed)
        except ValueError:
            pass
    rows = q.order_by(models.AuditLog.created_at.desc(), models.AuditLog.id.desc()).limit(min(limit, 500)).all()
    res = [schemas.AuditLogResponse.model_validate(r).model_dump() for r in rows]
    entity_cache.set(cache_key, res)
    return res


@app.get("/api/admin/notifications", response_model=List[schemas.NotificationResponse])
def list_admin_notifications_feed(
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    from cache_utils import entity_cache
    cached = entity_cache.get("admin_notifications")
    if cached is not None:
        return cached
    rows = (
        db.query(models.Notification)
        .order_by(models.Notification.created_at.desc(), models.Notification.id.desc())
        .limit(100)
        .all()
    )
    res = [schemas.NotificationResponse.model_validate(r).model_dump() for r in rows]
    entity_cache.set("admin_notifications", res, ttl=60.0)
    return res


@app.put("/api/admin/cashbook/upload-permissions", response_model=List[schemas.UserResponse])
def update_cashbook_upload_permissions(
    payload: schemas.CashbookUploadPermissionsUpdate,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    selected_ids = set(payload.user_ids or [])
    all_users = db.query(models.User).order_by(models.User.username.asc()).all()
    before_ids = [u.id for u in all_users if bool(getattr(u, "can_upload_csv", False))]
    for u in all_users:
        u.can_upload_csv = u.id in selected_ids
    _write_audit(
        db,
        admin_user,
        action="cashbook.upload_permissions_updated",
        entity_type="cashbook",
        entity_label="Upload CSV Access",
        before_data={"user_ids": before_ids},
        after_data={"user_ids": sorted(list(selected_ids))},
    )
    db.commit()
    for u in all_users:
        db.refresh(u)
        auth.invalidate_user_cache(u.username)
    from cache_utils import entity_cache
    entity_cache.invalidate("users")
    return all_users


@app.get("/api/consolidated/batches")
def list_consolidated_batches(
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    from cache_utils import consolidated_cache
    cached = consolidated_cache.get("batches")
    if cached is not None:
        return cached

    rows = (
        db.query(
            models.ConsolidatedTransaction.source_batch,
            func.count(models.ConsolidatedTransaction.id),
            func.min(models.ConsolidatedTransaction.date),
            func.max(models.ConsolidatedTransaction.date),
            func.max(models.ConsolidatedTransaction.created_at),
        )
        .group_by(models.ConsolidatedTransaction.source_batch)
        .order_by(func.max(models.ConsolidatedTransaction.created_at).desc())
        .all()
    )
    res = [
        {
            "source_batch": batch or "Manual / Legacy Import",
            "tx_count": int(cnt),
            "date_min": str(dmin) if dmin else None,
            "date_max": str(dmax) if dmax else None,
            "uploaded_at": schemas.serialize_utc_datetime(uat) if uat else None,
        }
        for batch, cnt, dmin, dmax, uat in rows
    ]
    consolidated_cache.set("batches", res)
    return res


@app.post("/api/consolidated/reset-secure")
def reset_all_consolidated_secure(
    payload: schemas.SecureResetPayload,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(auth.get_current_admin),
):
    if (payload.confirm_word or "").strip().upper() != "CLEAR":
        raise HTTPException(status_code=400, detail="Please type CLEAR to confirm wiping Cashbook data.")
    db_admin = db.query(models.User).filter(models.User.id == admin_user.id).first()
    if not db_admin or not auth.verify_password(payload.password or "", db_admin.hashed_password):
        raise HTTPException(status_code=403, detail="Incorrect admin password.")

    db.query(models.ConsolidatedSplit).delete()
    deleted_txs = db.query(models.ConsolidatedTransaction).delete()
    _write_audit(
        db,
        admin_user,
        action="cashbook.cleared",
        entity_type="cashbook",
        entity_label="Master Cashbook",
        before_data={"deleted_transactions": int(deleted_txs)},
    )
    db.commit()
    consolidated_service.invalidate_consolidated_cache()
    return {"message": f"Cleared {deleted_txs} Cashbook transactions.", "deleted_count": int(deleted_txs)}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True, log_level="info", access_log=True)
