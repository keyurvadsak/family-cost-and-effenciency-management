import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Date, JSON, Boolean, Index
from sqlalchemy.orm import relationship
from database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    display_name = Column(String, nullable=True)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default="member") # "admin" or "member"
    is_active = Column(Boolean, default=True, nullable=False)
    can_upload_csv = Column(Boolean, default=False, nullable=False)
    last_active_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    expenses_added = relationship("FamilyExpense", back_populates="creator")
    businesses_created = relationship("Business", foreign_keys="[Business.created_by]", back_populates="creator")
    records_added = relationship("BusinessRecord", back_populates="creator")

    __table_args__ = (
        Index("ix_users_role_active", "role", "is_active"),
    )


class FamilyMember(Base):
    __tablename__ = "family_members"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True, nullable=False) # e.g. Jayeshbhai
    avatar_color = Column(String, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    allowed_user_ids = Column(JSON, default=list, nullable=False)
    expense_notify_user_ids = Column(JSON, default=list, nullable=False)
    cashbook_accounts = Column(JSON, default=list, nullable=False)
    mention_keywords = Column(JSON, default=list, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    expenses = relationship("FamilyExpense", back_populates="family_member", cascade="all, delete-orphan")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    family_member_id = Column(Integer, ForeignKey("family_members.id", ondelete="CASCADE"), nullable=True)
    title = Column(String, nullable=False)
    message = Column(String, nullable=False)
    kind = Column(String, default="info", nullable=False) # "add_expense_reminder" | "expense_added"
    action_url = Column(String, nullable=True)
    params = Column(JSON, default=dict, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    read_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)

    __table_args__ = (
        Index("ix_notifications_user_read", "user_id", "is_read", "created_at"),
    )


class DeviceToken(Base):
    __tablename__ = "device_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String, unique=True, index=True, nullable=False)
    platform = Column(String, default="android", nullable=False)
    app_version = Column(String, nullable=True)
    last_seen_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    expenses_enabled = Column(Boolean, default=True, nullable=False)
    reminders_enabled = Column(Boolean, default=True, nullable=False)
    admin_enabled = Column(Boolean, default=True, nullable=False)
    quiet_start_hour = Column(Integer, nullable=True)
    quiet_end_hour = Column(Integer, nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class FamilyExpense(Base):
    __tablename__ = "family_expenses"

    id = Column(Integer, primary_key=True, index=True)
    family_member_id = Column(Integer, ForeignKey("family_members.id", ondelete="CASCADE"), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    category = Column(String, nullable=False, index=True) # e.g. Groceries, Bills, Medical
    description = Column(String, nullable=True)
    date = Column(Date, default=datetime.date.today, nullable=False, index=True)
    added_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    family_member = relationship("FamilyMember", back_populates="expenses")
    creator = relationship("User", back_populates="expenses_added")

    __table_args__ = (
        Index("ix_family_expense_member_date", "family_member_id", "date"),
    )


class Business(Base):
    __tablename__ = "businesses"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True, nullable=False)
    description = Column(String, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    manager_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    custom_columns = Column(JSON, default=list, nullable=False)
    is_archived = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    creator = relationship("User", foreign_keys=[created_by], back_populates="businesses_created")
    manager = relationship("User", foreign_keys=[manager_id])
    records = relationship("BusinessRecord", back_populates="business", cascade="all, delete-orphan")
    investments = relationship("BusinessInvestment", back_populates="business", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_businesses_mgr_archived", "manager_id", "is_archived"),
    )


class BusinessRecord(Base):
    __tablename__ = "business_records"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)
    date = Column(Date, default=datetime.date.today, nullable=False, index=True) # YYYY-MM-DD format
    cost = Column(Float, default=0.0, nullable=False)
    revenue = Column(Float, default=0.0, nullable=False)
    expenses = Column(Float, default=0.0, nullable=False) # standard operational expenses
    custom_data = Column(JSON, default=dict, nullable=False) # Dictionary storing custom attributes/values
    added_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    business = relationship("Business", back_populates="records")
    creator = relationship("User", back_populates="records_added")

    __table_args__ = (
        Index("ix_biz_record_biz_date", "business_id", "date"),
    )


class BusinessInvestment(Base):
    __tablename__ = "business_investments"

    id = Column(Integer, primary_key=True, index=True)
    business_id = Column(Integer, ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)
    person_name = Column(String, nullable=False)
    date = Column(Date, default=datetime.date.today, nullable=False, index=True) # YYYY-MM-DD format
    amount = Column(Float, nullable=False)
    type = Column(String, nullable=False) # "INVESTMENT" or "WITHDRAWAL"
    added_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    business = relationship("Business", back_populates="investments")
    creator = relationship("User")

    __table_args__ = (
        Index("ix_biz_inv_biz_date", "business_id", "date"),
    )


class ConsolidatedTransaction(Base):
    __tablename__ = "consolidated_transactions"

    id = Column(Integer, primary_key=True, index=True)
    tx_guid = Column(String, unique=True, index=True, nullable=False)  # GnuCash UUID or sha256 hash (100% duplicate prevention)
    date = Column(Date, index=True, nullable=False)
    number = Column(String, nullable=True)  # Voucher / Cheque number
    description = Column(String, index=True, nullable=False)
    notes = Column(String, nullable=True)

    # Financial metrics for Cashbook view
    inflow = Column(Float, default=0.0, nullable=False)  # Money into Cashbook (+)
    outflow = Column(Float, default=0.0, nullable=False)  # Money out of Cashbook (-)

    # Categorization and mapping
    primary_account = Column(String, index=True, nullable=False)  # E.g. "INCOME:LOOMS", "EXPENSES:Medical"
    category_group = Column(String, index=True, nullable=False)  # Human-readable Gujarati category group
    business_stream = Column(String, index=True, default="અન્ય વ્યવસાય / આવક", nullable=False)
    is_journal = Column(Boolean, default=False, nullable=False)  # True if non-cashbook transaction
    financial_year = Column(String, index=True, nullable=False)  # E.g. "2025-26"

    source_batch = Column(String, nullable=True)
    added_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    # Relationships
    splits = relationship("ConsolidatedSplit", back_populates="transaction", cascade="all, delete-orphan")
    creator = relationship("User")

    __table_args__ = (
        Index("ix_consolidated_tx_date_id", "date", "id"),
        Index("ix_consolidated_tx_fy_date", "financial_year", "date"),
        Index("ix_consolidated_tx_created_at", "created_at"),
    )


class ConsolidatedSplit(Base):
    __tablename__ = "consolidated_splits"

    id = Column(Integer, primary_key=True, index=True)
    transaction_id = Column(Integer, ForeignKey("consolidated_transactions.id", ondelete="CASCADE"), nullable=False, index=True)
    account_name = Column(String, index=True, nullable=False)
    account_type = Column(String, nullable=False, index=True)  # ASSET, LIABILITY, INCOME, EXPENSE, EQUITY
    amount = Column(Float, nullable=False)  # Positive = Debit, Negative = Credit
    memo = Column(String, nullable=True)

    # Relationship
    transaction = relationship("ConsolidatedTransaction", back_populates="splits")

    __table_args__ = (
        Index("ix_consolidated_split_acc_type", "account_name", "account_type"),
    )


class ConsolidatedAccount(Base):
    """
    Dynamic Account Registry for GnuCash Chart of Accounts.
    Allows zero-code dynamic management of any account, parent-child hierarchies,
    custom Gujarati display names, and business stream groupings.
    """
    __tablename__ = "consolidated_accounts"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, unique=True, index=True, nullable=False)  # E.g. "EXPENSES:BHEGA:BIG"
    name = Column(String, nullable=False)  # E.g. "BIG"
    parent_name = Column(String, index=True, nullable=True)  # E.g. "EXPENSES:BHEGA"
    root_type = Column(String, index=True, nullable=False)  # "ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"
    gujarati_name = Column(String, nullable=True)  # Custom or default Gujarati label
    business_stream = Column(String, nullable=True)  # Custom or inferred business stream
    display_order = Column(Integer, default=100)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class FinancialYear(Base):
    __tablename__ = "financial_years"

    id = Column(Integer, primary_key=True, index=True)
    label = Column(String, unique=True, index=True, nullable=False)
    start_date = Column(Date, nullable=False, index=True)
    end_date = Column(Date, nullable=False)
    is_locked = Column(Boolean, default=False, nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_username = Column(String, nullable=False)
    action = Column(String, nullable=False, index=True)
    entity_type = Column(String, nullable=False, index=True)
    entity_id = Column(Integer, nullable=True)
    entity_label = Column(String, nullable=True)
    before_data = Column(JSON, nullable=True)
    after_data = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False, index=True)
