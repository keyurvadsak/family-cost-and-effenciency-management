from fastapi import FastAPI, Depends, HTTPException, status, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel
from sqlalchemy import text, func, distinct
from sqlalchemy.orm import Session
from contextlib import asynccontextmanager
from typing import List, Optional

import models
import schemas
import auth
import consolidated_service
from database import engine, Base, get_db

# Lifespan manager to handle database startup seeding
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables
    Base.metadata.create_all(bind=engine)

    # Ensure performance indexes exist on existing tables (idempotent)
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
    ]
    with engine.begin() as conn:
        for stmt in index_ddl:
            try:
                conn.execute(text(stmt))
            except Exception as idx_err:
                print(f"Index DDL skipped ({stmt}): {idx_err}")
    
    # Initialize first admin if database is empty and credentials are provided
    db = next(get_db())
    try:
        if db.query(models.User).count() == 0:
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
        hashed_password=hashed_pwd,
        role=user_data.role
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


# ----------------- FAMILY MEMBER ENDPOINTS -----------------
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
    
    new_member = models.FamilyMember(name=member_data.name, allowed_user_ids=member_data.allowed_user_ids)
    db.add(new_member)
    db.commit()
    db.refresh(new_member)
    from cache_utils import entity_cache
    entity_cache.invalidate("family_members")
    return new_member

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
        # Check if all users exist
        if access_data.allowed_user_ids:
            users = db.query(models.User).filter(models.User.id.in_(access_data.allowed_user_ids)).all()
            if len(users) != len(set(access_data.allowed_user_ids)):
                raise HTTPException(status_code=404, detail="One or more users not found.")
            
    member.allowed_user_ids = access_data.allowed_user_ids
    db.commit()
    db.refresh(member)
    from cache_utils import entity_cache
    entity_cache.invalidate("family_members")
    return member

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
    return None


# ----------------- FAMILY EXPENSE ENDPOINTS -----------------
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
        category=expense_data.category,
        description=expense_data.description,
        date=expense_data.date,
        added_by=current_user.id
    )
    db.add(new_expense)
    db.commit()
    db.refresh(new_expense)
    from cache_utils import entity_cache
    entity_cache.invalidate(f"expenses:{expense_data.family_member_id}")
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
    db.delete(expense)
    db.commit()
    from cache_utils import entity_cache
    entity_cache.invalidate(f"expenses:{member_id_val}")
    return None


# ----------------- BUSINESS ENDPOINTS -----------------
@app.get("/api/businesses", response_model=List[schemas.BusinessResponse])
def get_businesses(db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    from cache_utils import entity_cache
    cached = entity_cache.get("businesses")
    if cached is not None:
        return cached
    rows = db.query(models.Business).order_by(models.Business.name).all()
    res = [schemas.BusinessResponse.model_validate(r).model_dump() for r in rows]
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
    from cache_utils import entity_cache
    entity_cache.invalidate("businesses")
    return new_biz

@app.delete("/api/businesses/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_business(
    id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    biz = db.query(models.Business).filter(models.Business.id == id).first()
    if not biz:
        raise HTTPException(status_code=404, detail="Business card not found.")
    
    if current_user.role != "admin" and biz.manager_id != current_user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to delete this business.")
    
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
    Dual CSV Upload:
    1. type_file (optional): Account Names and Types (type.csv)
    2. file (required): Transaction entries and splits (1711.csv)
    """
    content = await file.read()
    type_content = await type_file.read() if type_file else None
    result = consolidated_service.process_consolidated_csv(
        file_bytes=content,
        db=db,
        type_file_bytes=type_content,
        user_id=current_user.id,
        filename=file.filename
    )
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

    return query.order_by(models.ConsolidatedTransaction.date.desc(), models.ConsolidatedTransaction.id.desc()).offset(skip).limit(limit).all()

@app.get("/api/consolidated/summary", response_model=schemas.ConsolidatedSummaryResponse)
def get_consolidated_summary(
    financial_year: Optional[str] = None,
    month: Optional[str] = None,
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

    cache_key = f"summary:{financial_year}:{month}:{primary_account}:{business_stream}:{flow_type}:{category_group}:{search}:{tx_type}"
    cached_summary = consolidated_cache.get(cache_key)
    if cached_summary is not None:
        return cached_summary

    meta = consolidated_cache.get("summary_meta")
    if meta is None:
        cb_sum = db.query(func.sum(models.ConsolidatedSplit.amount)).filter(
            models.ConsolidatedSplit.account_name == "Cashbook"
        ).scalar() or 0.0

        all_years = [y[0] for y in db.query(distinct(models.ConsolidatedTransaction.financial_year)).order_by(models.ConsolidatedTransaction.financial_year.desc()).all() if y[0]]
        all_cats = [c[0] for c in db.query(distinct(models.ConsolidatedTransaction.category_group)).order_by(models.ConsolidatedTransaction.category_group.asc()).all() if c[0]]
        all_streams = [s[0] for s in db.query(distinct(models.ConsolidatedTransaction.business_stream)).order_by(models.ConsolidatedTransaction.business_stream.asc()).all() if s[0]]
        prim_accs = set(a[0] for a in db.query(distinct(models.ConsolidatedTransaction.primary_account)).all() if a[0])
        split_accs = set(s[0] for s in db.query(distinct(models.ConsolidatedSplit.account_name)).all() if s[0])
        all_accounts = sorted(list(prim_accs | split_accs))

        dates = [d[0] for d in db.query(distinct(models.ConsolidatedTransaction.date)).order_by(models.ConsolidatedTransaction.date.desc()).all() if d[0]]
        month_set = []
        seen_m = set()
        for d in dates:
            m_str = d.strftime("%Y-%m")
            if m_str not in seen_m:
                seen_m.add(m_str)
                month_set.append(m_str)

        root_sums = dict(
            db.query(
                models.ConsolidatedAccount.root_type,
                func.sum(models.ConsolidatedSplit.amount)
            ).join(
                models.ConsolidatedAccount,
                models.ConsolidatedSplit.account_name == models.ConsolidatedAccount.full_name
            ).group_by(models.ConsolidatedAccount.root_type).all()
        )
        tot_asset = float((root_sums.get('ASSET') or 0.0) + (root_sums.get('CASH') or 0.0) + (root_sums.get('BANK') or 0.0))
        tot_liab = abs(float(root_sums.get('LIABILITY') or 0.0))
        tot_diff = round(tot_asset - tot_liab, 2)
        tb_diff_raw = float(db.query(func.coalesce(func.sum(models.ConsolidatedSplit.amount), 0.0)).scalar() or 0.0)
        tb_diff_paise = int(round(tb_diff_raw * 100))

        meta = {
            "cb_sum": float(cb_sum),
            "tot_asset": tot_asset,
            "tot_liab": tot_liab,
            "tot_diff": tot_diff,
            "tb_reconciled": tb_diff_paise == 0,
            "tb_diff": tb_diff_paise / 100.0,
            "all_years": all_years,
            "month_set": month_set,
            "all_cats": all_cats,
            "all_streams": all_streams,
            "all_accounts": all_accounts,
        }
        consolidated_cache.set("summary_meta", meta)

    query = db.query(models.ConsolidatedTransaction)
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
        "net_cash_balance": meta["cb_sum"],
        "period_inflow": float(p_inflow),
        "period_outflow": float(p_outflow),
        "net_change": float(p_net),
        "total_count": total_count,
        "total_asset": meta["tot_asset"],
        "total_liability": meta["tot_liab"],
        "asset_liability_diff": meta["tot_diff"],
        "trial_balance_reconciled": meta["tb_reconciled"],
        "trial_balance_diff": meta["tb_diff"],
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
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_accounts_tree_data(db)

@app.get("/api/consolidated/balance-sheet")
def get_consolidated_balance_sheet(
    as_of_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_balance_sheet_data(db, as_of_date_str=as_of_date)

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
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return consolidated_service.get_account_statement_data(
        db, account_name=account, limit=limit, offset=offset, search=search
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
    current_user: models.User = Depends(auth.get_current_user)
):
    try:
        return consolidated_service.update_account_metadata(
            db,
            account_id=account_id,
            gujarati_name=payload.gujarati_name,
            business_stream=payload.business_stream,
            display_order=payload.display_order,
            is_active=payload.is_active
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

@app.post("/api/consolidated/sync-accounts")
def sync_accounts_endpoint(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    added = consolidated_service.sync_consolidated_accounts(db)
    consolidated_service.invalidate_consolidated_cache()
    return {"message": f"{added} નવા ખાતાઓ સફળતાપૂર્વક સિન્ક થયા.", "added_count": added}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True, log_level="info", access_log=True)
