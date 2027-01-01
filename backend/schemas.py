import datetime
from pydantic import BaseModel, Field, PlainSerializer
from typing import Annotated, List, Optional, Dict, Any, Union


def serialize_utc_datetime(dt: datetime.datetime) -> str:
    """Serialize DB naive UTC timestamps with an explicit 'Z' suffix so clients parse as UTC."""
    if dt.tzinfo is None:
        utc_dt = dt.replace(tzinfo=datetime.timezone.utc)
    else:
        utc_dt = dt.astimezone(datetime.timezone.utc)
    return utc_dt.isoformat().replace("+00:00", "Z")


def ist_today() -> datetime.date:
    """Return current calendar date in IST (Asia/Kolkata, UTC+05:30)."""
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5, minutes=30)).date()


UtcDatetime = Annotated[
    datetime.datetime,
    PlainSerializer(serialize_utc_datetime, return_type=str, when_used="always"),
]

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
    display_name: Optional[str] = None
    linked_member_id: Optional[int] = None
    can_upload_csv: bool = False

class UserAdminUpdate(BaseModel):
    display_name: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None
    can_upload_csv: Optional[bool] = None
    password: Optional[str] = None
    linked_member_id: Optional[int] = None

class CashbookUploadPermissionsUpdate(BaseModel):
    user_ids: List[int] = []

class UserResponse(BaseModel):
    id: int
    username: str
    display_name: Optional[str] = None
    role: str
    is_active: bool = True
    can_upload_csv: bool = False
    last_active_at: Optional[UtcDatetime] = None
    created_at: UtcDatetime

    class Config:
        from_attributes = True

# Family Member schemas
class FamilyMemberCreate(BaseModel):
    name: str
    avatar_color: Optional[str] = None
    is_active: bool = True
    allowed_user_ids: List[int] = []
    expense_notify_user_ids: List[int] = []
    cashbook_accounts: List[str] = []
    mention_keywords: List[str] = []

class FamilyMemberUpdate(BaseModel):
    name: Optional[str] = None
    avatar_color: Optional[str] = None
    is_active: Optional[bool] = None
    allowed_user_ids: Optional[List[int]] = None
    expense_notify_user_ids: Optional[List[int]] = None
    mention_keywords: Optional[List[str]] = None
    cashbook_accounts: Optional[List[str]] = None

class FamilyMemberUpdateAccess(BaseModel):
    allowed_user_ids: List[int] = []

class FamilyMemberRulesUpdate(BaseModel):
    cashbook_accounts: List[str] = []
    mention_keywords: List[str] = []
    notify_members: bool = False
    reminder_note: Optional[str] = None

class FamilyMemberNotifyRequest(BaseModel):
    user_ids: Optional[List[int]] = None
    message: Optional[str] = None

class FamilyMemberResponse(BaseModel):
    id: int
    name: str
    avatar_color: Optional[str] = None
    is_active: bool = True
    allowed_user_ids: List[int]
    expense_notify_user_ids: List[int] = []
    cashbook_accounts: List[str] = []
    mention_keywords: List[str] = []
    created_at: UtcDatetime

    class Config:
        from_attributes = True

# Family Expense schemas
class FamilyExpenseCreate(BaseModel):
    family_member_id: int
    amount: float = Field(gt=0)
    category: str = "ઘરખર્ચ"
    description: Optional[str] = None
    date: datetime.date = Field(default_factory=ist_today)

class FamilyExpenseResponse(BaseModel):
    id: int
    family_member_id: int
    amount: float
    category: str
    description: Optional[str]
    date: datetime.date
    added_by: Optional[int]
    created_at: UtcDatetime

    class Config:
        from_attributes = True

class CashbookMatchedExpenseItem(BaseModel):
    tx_id: int
    date: datetime.date
    description: str
    matched_keyword: str
    account_name: str
    account_gujarati_name: str
    contra_account: str
    amount: float

class FamilyExpenseFeedResponse(BaseModel):
    manual_expenses: List[FamilyExpenseResponse]
    cashbook_expenses: List[CashbookMatchedExpenseItem]
    cashbook_accounts: List[str] = []
    mention_keywords: List[str] = []

class NotificationResponse(BaseModel):
    id: int
    user_id: int
    actor_user_id: Optional[int] = None
    family_member_id: Optional[int] = None
    title: str
    message: str
    kind: str
    action_url: Optional[str] = None
    params: Dict[str, Any] = Field(default_factory=dict)
    is_read: bool
    read_at: Optional[UtcDatetime] = None
    created_at: UtcDatetime

    class Config:
        from_attributes = True


class NotificationUnreadCountResponse(BaseModel):
    unread_count: int
    latest_id: Optional[int] = None


class CapabilitiesResponse(BaseModel):
    push_devices: bool = True
    notification_preferences: bool = True
    burst_grouping: bool = True
    unread_count: bool = True
    reminder_schedules: bool = False
    auto_rules: bool = True
    csv_upload_permissions: bool = True


class DeviceTokenRegister(BaseModel):
    token: str
    platform: str = "android"
    app_version: Optional[str] = None


class DeviceTokenResponse(BaseModel):
    id: int
    token: str
    platform: str
    app_version: Optional[str] = None
    last_seen_at: UtcDatetime

    class Config:
        from_attributes = True


class NotificationPreferencePayload(BaseModel):
    expenses_enabled: bool = True
    reminders_enabled: bool = True
    admin_enabled: bool = True
    quiet_start_hour: Optional[int] = Field(default=None, ge=0, le=23)
    quiet_end_hour: Optional[int] = Field(default=None, ge=0, le=23)


class NotificationPreferenceResponse(NotificationPreferencePayload):
    updated_at: Optional[UtcDatetime] = None

    class Config:
        from_attributes = True

# Business schemas
class BusinessCreate(BaseModel):
    name: str
    description: Optional[str] = None
    manager_id: Optional[int] = None

class BusinessUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    manager_id: Optional[int] = None
    is_archived: Optional[bool] = None

class BusinessUpdateManager(BaseModel):
    manager_id: Optional[int] = None

class BusinessUpdateColumns(BaseModel):
    custom_columns: List[Union[str, Dict[str, Any]]]

class BusinessResponse(BaseModel):
    id: int
    name: str
    description: Optional[str]
    created_by: Optional[int]
    manager_id: Optional[int]
    custom_columns: List[Union[str, Dict[str, Any]]]
    is_archived: bool = False
    records_count: int = 0
    created_at: UtcDatetime

    class Config:
        from_attributes = True

# Business Record schemas
class BusinessRecordCreate(BaseModel):
    business_id: int
    date: datetime.date = Field(default_factory=ist_today)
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
    created_at: UtcDatetime

    class Config:
        from_attributes = True

# Business Investment schemas
class BusinessInvestmentCreate(BaseModel):
    business_id: int
    person_name: str
    date: datetime.date = Field(default_factory=ist_today)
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
    created_at: UtcDatetime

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
    created_at: UtcDatetime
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


class FinancialYearCreate(BaseModel):
    label: str
    start_date: datetime.date
    end_date: datetime.date


class FinancialYearResponse(BaseModel):
    id: int
    label: str
    start_date: datetime.date
    end_date: datetime.date
    is_locked: bool = False
    is_default: bool = False
    entries_count: int = 0
    created_at: UtcDatetime

    class Config:
        from_attributes = True


class FinancialYearLockPayload(BaseModel):
    is_locked: bool


class KeywordPreviewRequest(BaseModel):
    keywords: List[str]
    exclude_member_id: Optional[int] = None


class AuditLogResponse(BaseModel):
    id: int
    actor_user_id: Optional[int] = None
    actor_username: str
    action: str
    entity_type: str
    entity_id: Optional[int] = None
    entity_label: Optional[str] = None
    before_data: Optional[Dict[str, Any]] = None
    after_data: Optional[Dict[str, Any]] = None
    created_at: UtcDatetime

    class Config:
        from_attributes = True


class SecureResetPayload(BaseModel):
    confirm_word: str
    password: str
