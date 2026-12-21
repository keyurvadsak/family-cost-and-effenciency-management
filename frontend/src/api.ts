import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Inject Authorization headers dynamically
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('family_token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Broadcast 401 session expiration cleanly
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url || '';
    if (status === 401 && !url.includes('/auth/login')) {
      window.dispatchEvent(new CustomEvent('vadsak:session-expired'));
    }
    return Promise.reject(error);
  }
);

export function formatApiError(
  err: any,
  t: (k: 'networkErrorReason' | 'permissionErrorReason' | 'serverErrorReason') => string
): string {
  if (!err?.response) {
    return t('networkErrorReason');
  }
  const status = err.response.status;
  const detail = err.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }
  if (status === 403) return t('permissionErrorReason');
  return t('serverErrorReason');
}

// Types
import type { RawCustomColumn } from './lib/customColumns';

export interface User {
  id: number;
  username: string;
  display_name?: string | null;
  role: 'admin' | 'member';
  is_active?: boolean;
  can_upload_csv?: boolean;
  last_active_at?: string | null;
  created_at: string;
}

export interface FamilyMember {
  id: number;
  name: string;
  avatar_color?: string | null;
  is_active?: boolean;
  allowed_user_ids: number[];
  expense_notify_user_ids?: number[];
  cashbook_accounts?: string[];
  mention_keywords?: string[];
  created_at: string;
}

export interface FamilyExpense {
  id: number;
  family_member_id: number;
  amount: number;
  category: string;
  description: string | null;
  date: string; // YYYY-MM-DD
  added_by: number | null;
  created_at: string;
}

export interface CashbookMatchedExpense {
  tx_id: number;
  date: string;
  description: string;
  matched_keyword: string;
  account_name: string;
  account_gujarati_name: string;
  contra_account: string;
  amount: number;
}

export interface FamilyExpenseFeed {
  manual_expenses: FamilyExpense[];
  cashbook_expenses: CashbookMatchedExpense[];
  cashbook_accounts: string[];
  mention_keywords: string[];
}

export interface AppNotification {
  id: number;
  user_id: number;
  actor_user_id: number | null;
  family_member_id: number | null;
  title: string;
  message: string;
  kind: 'add_expense_reminder' | 'expense_added' | string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface Business {
  id: number;
  name: string;
  description: string | null;
  created_by: number | null;
  manager_id: number | null;
  custom_columns?: RawCustomColumn[];
  is_archived?: boolean;
  records_count?: number;
  created_at: string;
}

export interface BusinessRecord {
  id: number;
  business_id: number;
  date: string; // YYYY-MM-DD
  cost: number;
  revenue: number;
  expenses: number;
  custom_data: Record<string, any>;
  added_by: number | null;
  created_at: string;
}

export interface BusinessInvestment {
  id: number;
  business_id: number;
  person_name: string;
  date: string;
  amount: number;
  type: "INVESTMENT" | "WITHDRAWAL";
  added_by: number | null;
  created_at: string;
}

// Authentication API methods
export const authApi = {
  login: async (username: string, password: string): Promise<string> => {
    const response = await api.post('/auth/login-json', { username, password });
    const { access_token } = response.data;
    localStorage.setItem('family_token', access_token);
    return access_token;
  },
  logout: () => {
    localStorage.removeItem('family_token');
  },
  getCurrentUser: async (): Promise<User> => {
    const response = await api.get('/auth/me');
    return response.data;
  },
  register: async (username: string, password: string, role: string = 'member'): Promise<User> => {
    const response = await api.post('/auth/register', { username, password, role });
    return response.data;
  },
  getUsers: async (): Promise<User[]> => {
    const response = await api.get('/users');
    return response.data;
  }
};

// Family Member API methods
export const familyApi = {
  list: async (): Promise<FamilyMember[]> => {
    const response = await api.get('/family-members');
    return response.data;
  },
  create: async (
    name: string,
    allowed_user_ids?: number[],
    cashbook_accounts?: string[],
    mention_keywords?: string[],
    opts?: { avatar_color?: string | null; is_active?: boolean; expense_notify_user_ids?: number[] }
  ): Promise<FamilyMember> => {
    const response = await api.post('/family-members', {
      name,
      allowed_user_ids: allowed_user_ids || [],
      expense_notify_user_ids: opts?.expense_notify_user_ids || [],
      cashbook_accounts: cashbook_accounts || ['ALL_EXPENSES'],
      mention_keywords: mention_keywords || [],
      avatar_color: opts?.avatar_color,
      is_active: opts?.is_active ?? true,
    });
    return response.data;
  },
  update: async (
    id: number,
    payload: {
      name?: string;
      avatar_color?: string | null;
      is_active?: boolean;
      allowed_user_ids?: number[];
      expense_notify_user_ids?: number[];
    }
  ): Promise<FamilyMember> => {
    const response = await api.patch(`/family-members/${id}`, payload);
    return response.data;
  },
  updateAccess: async (id: number, allowed_user_ids: number[]): Promise<FamilyMember> => {
    const response = await api.patch(`/family-members/${id}/access`, { allowed_user_ids });
    return response.data;
  },
  updateRules: async (
    id: number,
    payload: {
      cashbook_accounts: string[];
      mention_keywords: string[];
      notify_members?: boolean;
      reminder_note?: string;
    }
  ): Promise<FamilyMember> => {
    const response = await api.patch(`/family-members/${id}/rules`, payload);
    return response.data;
  },
  notifyMembers: async (
    id: number,
    payload: { user_ids?: number[]; message?: string }
  ): Promise<{ notified_count: number }> => {
    const response = await api.post(`/family-members/${id}/notify`, payload);
    return response.data;
  },
  delete: async (id: number): Promise<void> => {
    await api.delete(`/family-members/${id}`);
  }
};

// Family Expense API methods
export const expenseApi = {
  listByMember: async (familyMemberId: number): Promise<FamilyExpense[]> => {
    const response = await api.get(`/expenses/${familyMemberId}`);
    return response.data;
  },
  getFeedByMember: async (familyMemberId: number): Promise<FamilyExpenseFeed> => {
    const response = await api.get(`/expenses/${familyMemberId}/feed`);
    return response.data;
  },
  getBhegaFeed: async (): Promise<FamilyExpenseFeed> => {
    const response = await api.get('/expenses/bhega/feed');
    return response.data;
  },
  create: async (payload: {
    family_member_id: number;
    amount: number;
    category?: string;
    description?: string;
    date?: string;
  }): Promise<FamilyExpense> => {
    const response = await api.post('/expenses', payload);
    return response.data;
  },
  delete: async (id: number): Promise<void> => {
    await api.delete(`/expenses/${id}`);
  }
};

export const notificationApi = {
  list: async (): Promise<AppNotification[]> => {
    const response = await api.get('/notifications');
    return response.data;
  },
  markRead: async (id: number): Promise<void> => {
    await api.post(`/notifications/${id}/read`);
  },
  markAllRead: async (): Promise<void> => {
    await api.post('/notifications/read-all');
  },
};

// Business API methods
export const businessApi = {
  list: async (): Promise<Business[]> => {
    const response = await api.get('/businesses');
    return response.data;
  },
  create: async (name: string, description?: string, manager_id?: number): Promise<Business> => {
    const response = await api.post('/businesses', { name, description, manager_id });
    return response.data;
  },
  updateManager: async (id: number, manager_id?: number | null): Promise<Business> => {
    const response = await api.patch(`/businesses/${id}/manager`, { manager_id });
    return response.data;
  },
  update: async (
    id: number,
    payload: {
      name?: string;
      description?: string | null;
      manager_id?: number | null;
      is_archived?: boolean;
    }
  ): Promise<Business> => {
    const response = await api.patch(`/businesses/${id}`, payload);
    return response.data;
  },
  updateColumns: async (id: number, custom_columns: RawCustomColumn[]): Promise<Business> => {
    const response = await api.put(`/businesses/${id}/columns`, { custom_columns });
    return response.data;
  },
  delete: async (id: number): Promise<void> => {
    await api.delete(`/businesses/${id}`);
  },
  getRecords: async (business_id: number): Promise<BusinessRecord[]> => {
    const response = await api.get(`/businesses/${business_id}/records`);
    return response.data;
  },
  saveRecord: async (payload: {
    business_id: number;
    date: string;
    cost: number;
    revenue: number;
    expenses: number;
    custom_data: Record<string, any>;
  }): Promise<BusinessRecord> => {
    const response = await api.post('/business-records', payload);
    return response.data;
  },
  updateRecord: async (
    recordId: number,
    payload: {
      business_id: number;
      date: string;
      cost: number;
      revenue: number;
      expenses: number;
      custom_data: Record<string, any>;
    }
  ): Promise<BusinessRecord> => {
    const response = await api.put(`/business-records/${recordId}`, payload);
    return response.data;
  },
  deleteRecord: async (id: number): Promise<void> => {
    await api.delete(`/business-records/${id}`);
  },
  getInvestments: async (business_id: number): Promise<BusinessInvestment[]> => {
    const response = await api.get(`/businesses/${business_id}/investments`);
    return response.data;
  },
  saveInvestment: async (payload: {
    business_id: number;
    person_name: string;
    date: string;
    amount: number;
    type: "INVESTMENT" | "WITHDRAWAL";
  }): Promise<BusinessInvestment> => {
    const response = await api.post('/business-investments', payload);
    return response.data;
  },
  deleteInvestment: async (investment_id: number): Promise<void> => {
    await api.delete(`/business-investments/${investment_id}`);
  }
};

export const financialYearApi = {
  list: async (): Promise<FinancialYear[]> => {
    const response = await api.get('/financial-years');
    return response.data;
  },
  create: async (payload: { label: string; start_date: string; end_date: string }): Promise<FinancialYear> => {
    const response = await api.post('/financial-years', payload);
    return response.data;
  },
  update: async (id: number, payload: { label: string; start_date: string; end_date: string }): Promise<FinancialYear> => {
    const response = await api.put(`/financial-years/${id}`, payload);
    return response.data;
  },
  lock: async (id: number, is_locked: boolean): Promise<FinancialYear> => {
    const response = await api.patch(`/financial-years/${id}/lock`, { is_locked });
    return response.data;
  },
  setDefault: async (id: number): Promise<FinancialYear> => {
    const response = await api.post(`/financial-years/${id}/default`);
    return response.data;
  },
  delete: async (id: number): Promise<void> => {
    await api.delete(`/financial-years/${id}`);
  },
};

export const adminApi = {
  getOverview: async (): Promise<AdminOverviewData> => {
    const response = await api.get('/admin/overview');
    return response.data;
  },
  previewKeywords: async (keywords: string[], exclude_member_id?: number): Promise<KeywordPreviewResult> => {
    const response = await api.post('/admin/keyword-preview', { keywords, exclude_member_id });
    return response.data;
  },
  createUser: async (payload: {
    username: string;
    password: string;
    role: 'admin' | 'member';
    display_name?: string;
    linked_member_id?: number;
    can_upload_csv?: boolean;
  }): Promise<User> => {
    const response = await api.post('/admin/users', payload);
    return response.data;
  },
  updateUser: async (
    id: number,
    payload: {
      display_name?: string;
      role?: 'admin' | 'member';
      is_active?: boolean;
      can_upload_csv?: boolean;
      password?: string;
      linked_member_id?: number | null;
    }
  ): Promise<User> => {
    const response = await api.patch(`/admin/users/${id}`, payload);
    return response.data;
  },
  deleteUser: async (id: number): Promise<void> => {
    await api.delete(`/admin/users/${id}`);
  },
  updateCashbookUploadPermissions: async (user_ids: number[]): Promise<User[]> => {
    const response = await api.put('/admin/cashbook/upload-permissions', { user_ids });
    return response.data;
  },
  getAuditLogs: async (params?: { start_date?: string; end_date?: string; actor_user_id?: number }): Promise<AuditLogEntry[]> => {
    const response = await api.get('/admin/audit-logs', { params });
    return response.data;
  },
  getAdminNotifications: async (): Promise<AppNotification[]> => {
    const response = await api.get('/admin/notifications');
    return response.data;
  },
};


// ═══════════════════════════════════════════════════════════════
// CONSOLIDATED MASTER JOINT LEDGER (બધા નો મિક્સ હિસાબ)
// ═══════════════════════════════════════════════════════════════

export interface FinancialYear {
  id: number;
  label: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;   // YYYY-MM-DD
  is_locked?: boolean;
  is_default?: boolean;
  entries_count?: number;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor_user_id: number | null;
  actor_username: string;
  action: string;
  entity_type: string;
  entity_id: number | null;
  entity_label: string | null;
  before_data?: Record<string, any> | null;
  after_data?: Record<string, any> | null;
  created_at: string;
}

export interface AdminOverviewData {
  counts: {
    family_members: number;
    businesses: number;
    active_users: number;
    total_users: number;
    current_fy: string;
  };
  needs_attention: {
    members_without_login: { id: number; name: string }[];
    businesses_without_operator: { id: number; name: string }[];
    unmatched_cashbook_count: number;
  };
  recent_activity: AuditLogEntry[];
}

export interface KeywordPreviewResult {
  match_count: number;
  total_amount: number;
  matches: CashbookMatchedExpense[];
  conflicts: { keyword: string; member_id: number; member_name: string }[];
  warnings: string[];
}

export interface ConsolidatedBatch {
  source_batch: string;
  tx_count: number;
  date_min: string | null;
  date_max: string | null;
  uploaded_at: string | null;
}

export interface ConsolidatedSplit {
  id: number;
  transaction_id: number;
  account_name: string;
  account_type: string;
  amount: number;
  memo?: string | null;
}

export interface ConsolidatedTransaction {
  id: number;
  tx_guid: string;
  date: string;
  number?: string | null;
  description: string;
  notes?: string | null;
  inflow: number;
  outflow: number;
  primary_account: string;
  category_group: string;
  business_stream: string;
  is_journal: boolean;
  financial_year: string;
  source_batch?: string | null;
  added_by?: number | null;
  created_at: string;
  splits: ConsolidatedSplit[];
}

export interface ConsolidatedUploadResponse {
  total_rows_parsed: number;
  total_transactions_in_file: number;
  new_transactions_added: number;
  duplicate_transactions_skipped: number;
  is_duplicate_file: boolean;
  message: string;
  date_min?: string | null;
  date_max?: string | null;
}

export interface ConsolidatedSummary {
  net_cash_balance: number;
  period_inflow: number;
  period_outflow: number;
  net_change: number;
  total_count: number;
  total_asset?: number;
  total_liability?: number;
  asset_liability_diff?: number;
  trial_balance_reconciled?: boolean;
  trial_balance_diff?: number;
  available_years: string[];
  available_months: string[];
  available_categories: string[];
  available_streams: string[];
  available_accounts: string[];
}

export interface ConsolidatedFilterParams {
  financial_year?: string;
  month?: string;
  start_date?: string;
  end_date?: string;
  primary_account?: string;
  business_stream?: string;
  flow_type?: string;
  category_group?: string;
  search?: string;
  tx_type?: string;
  skip?: number;
  limit?: number;
}

export interface AccountTreeNode {
  name: string;
  full_name: string;
  type: string;
  gujarati_name?: string;
  balance: number;
  tx_count: number;
  has_children?: boolean;
  children: AccountTreeNode[];
}

export interface StatementItem {
  id?: number;
  name: string;
  full_name: string;
  parent_name?: string | null;
  root_type?: string;
  balance: number;
  direct_balance?: number;
  gujarati_name?: string;
  business_stream?: string;
  has_children?: boolean;
  children?: StatementItem[];
}

export type BalanceSheetItem = StatementItem;
export type IncomeStatementItem = StatementItem;

export interface BalanceSheetData {
  as_of_date: string;
  as_of_date_formatted: string;
  assets: {
    root_name: string;
    root_total: number;
    children: StatementItem[];
    standalone: StatementItem[];
    total_asset: number;
    tree?: StatementItem[];
  };
  liabilities: {
    root_name: string;
    root_total: number;
    children: StatementItem[];
    standalone?: StatementItem[];
    total_liability: number;
    tree?: StatementItem[];
  };
  equity: {
    accounts?: StatementItem[];
    capital_acc: number;
    capital_acc_name: string;
    capital_acc_full: string;
    unrealized_gains: number;
    retained_earnings: number;
    total_equity: number;
    tree?: StatementItem[];
  };
  total_liability_and_equity: number;
}

export interface IncomeStatementData {
  start_date: string;
  end_date: string;
  start_date_formatted: string;
  end_date_formatted: string;
  income: {
    root_name: string;
    root_total: number;
    children: StatementItem[];
    total_income: number;
    tree?: StatementItem[];
  };
  expense: {
    root_name: string;
    root_total: number;
    bhega?: StatementItem | null;
    children: StatementItem[];
    total_expense: number;
    tree?: StatementItem[];
  };
  net_income: number;
}

export interface ConsolidatedAccountRecord {
  id: number;
  full_name: string;
  name: string;
  parent_name: string | null;
  root_type: string;
  gujarati_name: string | null;
  business_stream: string | null;
  display_order: number;
  is_active: boolean;
}

export interface AccountStatementTx {
  id: number;
  date: string;
  description: string;
  notes?: string | null;
  primary_account: string;
  business_stream: string;
  transfer_account?: string;
  transfer_account_label?: string;
  debit?: number;
  credit?: number;
  running_balance?: number;
  running_signed?: number;
  balance_side?: 'Dr' | 'Cr';
  tx_reconciled?: boolean;
  inflow: number;
  outflow: number;
  split_amount: number;
  splits: Array<{
    account_name: string;
    amount: number;
    memo?: string | null;
  }>;
}

export interface AccountStatementData {
  account_name: string;
  root_type?: string;
  gujarati_name?: string;
  opening_balance?: number;
  total_debit?: number;
  total_credit?: number;
  closing_balance?: number;
  closing_signed?: number;
  closing_side?: 'Dr' | 'Cr';
  reconciled?: boolean;
  unbalanced_count?: number;
  total_inflow: number;
  total_outflow: number;
  net_balance: number;
  transaction_count: number;
  total_matching?: number;
  has_more?: boolean;
  transactions: AccountStatementTx[];
}

export const consolidatedApi = {
  getAccountsTree: async (params?: { start_date?: string; end_date?: string }): Promise<AccountTreeNode[]> => {
    const response = await api.get('/consolidated/accounts-tree', { params });
    return response.data;
  },
  getBalanceSheet: async (
    asOfDate?: string,
    startDate?: string,
    endDate?: string
  ): Promise<BalanceSheetData> => {
    const response = await api.get('/consolidated/balance-sheet', {
      params: { as_of_date: asOfDate, start_date: startDate, end_date: endDate },
    });
    return response.data;
  },
  getIncomeStatement: async (startDate?: string, endDate?: string): Promise<IncomeStatementData> => {
    const response = await api.get('/consolidated/income-statement', { params: { start_date: startDate, end_date: endDate } });
    return response.data;
  },
  getAccountStatement: async (
    account: string,
    opts?: { limit?: number; offset?: number; search?: string; start_date?: string; end_date?: string }
  ): Promise<AccountStatementData> => {
    const response = await api.get('/consolidated/account-statement', {
      params: { account, ...opts },
    });
    return response.data;
  },
  upload: async (file: File, typeFile?: File | null): Promise<ConsolidatedUploadResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    if (typeFile) {
      formData.append('type_file', typeFile);
    }
    const response = await api.post('/consolidated/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },
  getTransactions: async (params?: ConsolidatedFilterParams): Promise<ConsolidatedTransaction[]> => {
    const response = await api.get('/consolidated/transactions', { params });
    return response.data;
  },
  getSummary: async (params?: ConsolidatedFilterParams): Promise<ConsolidatedSummary> => {
    const response = await api.get('/consolidated/summary', { params });
    return response.data;
  },
  deleteTransaction: async (id: number): Promise<void> => {
    await api.delete(`/consolidated/transactions/${id}`);
  },
  resetAll: async (): Promise<{ message: string }> => {
    const response = await api.delete('/consolidated/reset');
    return response.data;
  },
  resetAllSecure: async (confirm_word: string, password: string): Promise<{ message: string; deleted_count: number }> => {
    const response = await api.post('/consolidated/reset-secure', { confirm_word, password });
    return response.data;
  },
  getBatches: async (): Promise<ConsolidatedBatch[]> => {
    const response = await api.get('/consolidated/batches');
    return response.data;
  },
  getAccountsList: async (): Promise<ConsolidatedAccountRecord[]> => {
    const response = await api.get('/consolidated/accounts');
    return response.data;
  },
  updateAccount: async (
    accountId: number,
    payload: { gujarati_name?: string; business_stream?: string; display_order?: number; is_active?: boolean }
  ): Promise<ConsolidatedAccountRecord> => {
    const response = await api.put(`/consolidated/accounts/${accountId}`, payload);
    return response.data;
  },
  syncAccounts: async (): Promise<{ message: string; added_count: number }> => {
    const response = await api.post('/consolidated/sync-accounts');
    return response.data;
  },
};
