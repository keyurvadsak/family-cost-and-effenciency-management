import datetime
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any

# Authentication Token schemas
class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    username: Optional[str] = None
    role: Optional[str] = None

# User schemas
class UserCreate(BaseModel):
    username: str
    password: str
    role: Optional[str] = "member"

class UserResponse(BaseModel):
    id: int
    username: str
    role: str
    created_at: datetime.datetime

    class Config:
        from_attributes = True

# Family Member schemas
class FamilyMemberCreate(BaseModel):
    name: str
    allowed_user_ids: List[int] = []

class FamilyMemberUpdateAccess(BaseModel):
    allowed_user_ids: List[int] = []

class FamilyMemberResponse(BaseModel):
    id: int
    name: str
    allowed_user_ids: List[int]
    created_at: datetime.datetime

    class Config:
        from_attributes = True

# Family Expense schemas
class FamilyExpenseCreate(BaseModel):
    family_member_id: int
    amount: float = Field(gt=0)
    category: str
    description: Optional[str] = None
    date: datetime.date = Field(default_factory=datetime.date.today)

class FamilyExpenseResponse(BaseModel):
    id: int
    family_member_id: int
    amount: float
    category: str
    description: Optional[str]
    date: datetime.date
    added_by: Optional[int]
    created_at: datetime.datetime

    class Config:
        from_attributes = True

# Business schemas
class BusinessCreate(BaseModel):
    name: str
    description: Optional[str] = None
    manager_id: Optional[int] = None

class BusinessUpdateManager(BaseModel):
    manager_id: Optional[int] = None

class BusinessUpdateColumns(BaseModel):
    custom_columns: List[str]

class BusinessResponse(BaseModel):
    id: int
    name: str
    description: Optional[str]
    created_by: Optional[int]
    manager_id: Optional[int]
    custom_columns: List[str]
    created_at: datetime.datetime

    class Config:
        from_attributes = True

# Business Record schemas
class BusinessRecordCreate(BaseModel):
    business_id: int
    date: datetime.date = Field(default_factory=datetime.date.today)
    cost: float = Field(default=0.0, ge=0)
    revenue: float = Field(default=0.0, ge=0)
    expenses: float = Field(default=0.0, ge=0)
    custom_data: Dict[str, Any] = Field(default_factory=dict)

class BusinessRecordResponse(BaseModel):
    id: int
    business_id: int
    date: datetime.date
    cost: float
    revenue: float
    expenses: float
    custom_data: Dict[str, Any]
    added_by: Optional[int]
    created_at: datetime.datetime

    class Config:
        from_attributes = True

# Business Investment schemas
class BusinessInvestmentCreate(BaseModel):
    business_id: int
    person_name: str
    date: datetime.date = Field(default_factory=datetime.date.today)
    amount: float = Field(gt=0)
    type: str # "INVESTMENT" or "WITHDRAWAL"

class BusinessInvestmentResponse(BaseModel):
    id: int
    business_id: int
    person_name: str
    date: datetime.date
    amount: float
    type: str
    added_by: Optional[int]
    created_at: datetime.datetime

    class Config:
        from_attributes = True


# Consolidated Master Ledger schemas (બધા નો મિક્સ હિસાબ)
class ConsolidatedSplitResponse(BaseModel):
    id: int
    transaction_id: int
    account_name: str
    account_type: str
    amount: float
    memo: Optional[str] = None

    class Config:
        from_attributes = True


class ConsolidatedTransactionResponse(BaseModel):
    id: int
    tx_guid: str
    date: datetime.date
    number: Optional[str] = None
    description: str
    notes: Optional[str] = None
    inflow: float
    outflow: float
    primary_account: str
    category_group: str
    business_stream: str = "અન્ય વ્યવસાય / આવક"
    is_journal: bool
    financial_year: str
    source_batch: Optional[str] = None
    added_by: Optional[int] = None
    created_at: datetime.datetime
    splits: List[ConsolidatedSplitResponse] = []

    class Config:
        from_attributes = True


class ConsolidatedUploadResponse(BaseModel):
    total_rows_parsed: int
    total_transactions_in_file: int
    new_transactions_added: int
    duplicate_transactions_skipped: int
    is_duplicate_file: bool
    message: str
    date_min: Optional[str] = None
    date_max: Optional[str] = None


class ConsolidatedSummaryResponse(BaseModel):
    net_cash_balance: float
    period_inflow: float
    period_outflow: float
    net_change: float
    total_count: int
    total_asset: float = 0.0
    total_liability: float = 0.0
    asset_liability_diff: float = 0.0
    trial_balance_reconciled: bool = True
    trial_balance_diff: float = 0.0
    available_years: List[str]
    available_months: List[str]
    available_categories: List[str]
    available_streams: List[str] = []
    available_accounts: List[str] = []
