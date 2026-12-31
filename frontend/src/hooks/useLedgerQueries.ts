import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  authApi,
  familyApi,
  expenseApi,
  businessApi,
  consolidatedApi,
  notificationApi,
  financialYearApi,
  adminApi,
  type FamilyMember,
  type FamilyExpense,
  type FamilyExpenseFeed,
  type Business,
  type BusinessRecord,
  type BusinessInvestment,
  type ConsolidatedAccountRecord,
} from '../api';
import { queryClient, queryKeys } from '../lib/queryClient';
import { getIstTodayIso } from '../lib/dateInput';

// ═══════════════════════════════════════════════════════════════
// PREFETCH HELPERS (Hover / Focus / Post-login route warming)
// ═══════════════════════════════════════════════════════════════

export function prefetchAfterLogin() {
  void queryClient.prefetchQuery({
    queryKey: queryKeys.familyMembers,
    queryFn: () => familyApi.list(),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.businesses,
    queryFn: () => businessApi.list(),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.consolidatedSummary('all:all'),
    queryFn: () => consolidatedApi.getSummary(),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.financialYears,
    queryFn: () => financialYearApi.list(),
  });
}

export function prefetchMemberExpenses(memberId: number) {
  void queryClient.prefetchQuery({
    queryKey: queryKeys.familyExpensesFeed(memberId),
    queryFn: () => expenseApi.getFeedByMember(memberId),
  });
}

export function prefetchBhegaExpenses() {
  void queryClient.prefetchQuery({
    queryKey: queryKeys.bhegaExpensesFeed,
    queryFn: () => expenseApi.getBhegaFeed(),
  });
}

export function prefetchBusinessDetail(bizId: number) {
  void queryClient.prefetchQuery({
    queryKey: queryKeys.businessRecords(bizId),
    queryFn: () => businessApi.getRecords(bizId),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.businessInvestments(bizId),
    queryFn: () => businessApi.getInvestments(bizId),
  });
}

export function prefetchConsolidatedPortal() {
  void queryClient.prefetchQuery({
    queryKey: queryKeys.consolidatedSummary('all:all'),
    queryFn: () => consolidatedApi.getSummary(),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.consolidatedTree('', ''),
    queryFn: () => consolidatedApi.getAccountsTree(),
  });
}

export function prefetchAccountStatement(account: string, startDate?: string, endDate?: string) {
  if (!account) return;
  const s = startDate || '';
  const e = endDate || '';
  void queryClient.prefetchQuery({
    queryKey: queryKeys.accountStatement(account, '', s, e),
    queryFn: () =>
      consolidatedApi.getAccountStatement(account, {
        ...(s ? { start_date: s } : {}),
        ...(e ? { end_date: e } : {}),
      }),
  });
}

// ═══════════════════════════════════════════════════════════════
// CORE QUERIES
// ═══════════════════════════════════════════════════════════════

export function useUsersQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => authApi.getUsers(),
    enabled,
  });
}

export function useFamilyMembersQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.familyMembers,
    queryFn: () => familyApi.list(),
    enabled,
  });
}

export function useFamilyExpensesQuery(memberId: number | null) {
  return useQuery({
    queryKey: queryKeys.familyExpenses(memberId ?? 0),
    queryFn: () => expenseApi.listByMember(memberId!),
    enabled: Boolean(memberId),
  });
}

export function useBusinessesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.businesses,
    queryFn: () => businessApi.list(),
    enabled,
  });
}

export function useBusinessRecordsQuery(bizId: number | null) {
  return useQuery({
    queryKey: queryKeys.businessRecords(bizId ?? 0),
    queryFn: () => businessApi.getRecords(bizId!),
    enabled: Boolean(bizId),
  });
}

export function useBusinessInvestmentsQuery(bizId: number | null) {
  return useQuery({
    queryKey: queryKeys.businessInvestments(bizId ?? 0),
    queryFn: () => businessApi.getInvestments(bizId!),
    enabled: Boolean(bizId),
  });
}

export function useConsolidatedSummaryQuery(startDate?: string, endDate?: string, enabled = true) {
  const s = startDate || '';
  const e = endDate || '';
  return useQuery({
    queryKey: queryKeys.consolidatedSummary(`${s || 'all'}:${e || 'all'}`),
    queryFn: () =>
      consolidatedApi.getSummary({
        ...(s ? { start_date: s } : {}),
        ...(e ? { end_date: e } : {}),
      }),
    enabled,
  });
}

export function useConsolidatedTreeQuery(enabled = true, startDate?: string, endDate?: string) {
  const s = startDate || '';
  const e = endDate || '';
  return useQuery({
    queryKey: queryKeys.consolidatedTree(s, e),
    queryFn: () =>
      consolidatedApi.getAccountsTree(
        s || e ? { ...(s ? { start_date: s } : {}), ...(e ? { end_date: e } : {}) } : undefined
      ),
    enabled,
  });
}

export function useBalanceSheetQuery(startDate?: string, endDate?: string, enabled = true) {
  const s = startDate || '';
  const e = endDate || '';
  return useQuery({
    queryKey: queryKeys.balanceSheet(s, e),
    queryFn: () => consolidatedApi.getBalanceSheet(undefined, s || undefined, e || undefined),
    enabled,
  });
}

export function useIncomeStatementQuery(startDate: string, endDate: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.incomeStatement(startDate, endDate),
    queryFn: () => consolidatedApi.getIncomeStatement(startDate, endDate),
    enabled,
  });
}

export function useAccountStatementQuery(
  account: string | null,
  startDate?: string,
  endDate?: string
) {
  const s = startDate || '';
  const e = endDate || '';
  return useQuery({
    queryKey: queryKeys.accountStatement(account ?? '', '', s, e),
    queryFn: () =>
      consolidatedApi.getAccountStatement(account!, {
        ...(s ? { start_date: s } : {}),
        ...(e ? { end_date: e } : {}),
      }),
    enabled: Boolean(account),
    retry: 1,
    retryDelay: 250,
  });
}

export function useConsolidatedAccountsListQuery(enabled = false) {
  return useQuery({
    queryKey: queryKeys.consolidatedAccounts,
    queryFn: () => consolidatedApi.getAccountsList(),
    enabled,
  });
}

export function useFamilyExpenseFeedQuery(memberId: number | null) {
  return useQuery({
    queryKey: queryKeys.familyExpensesFeed(memberId ?? 0),
    queryFn: () => expenseApi.getFeedByMember(memberId!),
    enabled: Boolean(memberId),
  });
}

export function useBhegaExpenseFeedQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.bhegaExpensesFeed,
    queryFn: () => expenseApi.getBhegaFeed(),
    enabled,
  });
}

export function useNotificationsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => notificationApi.list(),
    enabled,
    refetchInterval: 30000,
  });
}

export function useFinancialYearsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.financialYears,
    queryFn: () => financialYearApi.list(),
    enabled,
  });
}

export function useAdminOverviewQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminOverview,
    queryFn: () => adminApi.getOverview(),
    enabled,
  });
}

export function useAdminAuditLogsQuery(
  params?: { start_date?: string; end_date?: string; actor_user_id?: number },
  enabled = true
) {
  const key = JSON.stringify(params || {});
  return useQuery({
    queryKey: queryKeys.adminAuditLogs(key),
    queryFn: () => adminApi.getAuditLogs(params),
    enabled,
  });
}

export function useAdminNotificationsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminNotifications,
    queryFn: () => adminApi.getAdminNotifications(),
    enabled,
  });
}

export function useConsolidatedBatchesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.consolidatedBatches,
    queryFn: () => consolidatedApi.getBatches(),
    enabled,
  });
}

// ═══════════════════════════════════════════════════════════════
// OPTIMISTIC MUTATIONS WITH ROLLBACK & TARGETED INVALIDATION
// ═══════════════════════════════════════════════════════════════

export function useCreateExpenseMutation(memberId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      family_member_id: number;
      amount: number;
      category?: string;
      description?: string;
      date?: string;
    }) => expenseApi.create(payload),
    onMutate: async (payload) => {
      const key = queryKeys.familyExpenses(memberId);
      const feedKey = queryKeys.familyExpensesFeed(memberId);
      await qc.cancelQueries({ queryKey: key });
      await qc.cancelQueries({ queryKey: feedKey });
      const prev = qc.getQueryData<FamilyExpense[]>(key);
      const prevFeed = qc.getQueryData<FamilyExpenseFeed>(feedKey);
      const optimistic: FamilyExpense = {
        id: -Date.now(),
        family_member_id: payload.family_member_id,
        amount: payload.amount,
        category: payload.category || 'ઘરખર્ચ',
        description: payload.description || null,
        date: payload.date || getIstTodayIso(),
        added_by: null,
        created_at: new Date().toISOString(),
      };
      qc.setQueryData<FamilyExpense[]>(key, (old) => [optimistic, ...(old || [])]);
      if (prevFeed) {
        qc.setQueryData<FamilyExpenseFeed>(feedKey, {
          ...prevFeed,
          manual_expenses: [optimistic, ...prevFeed.manual_expenses],
        });
      }
      return { prev, prevFeed };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.familyExpenses(memberId), ctx.prev);
      }
      if (ctx?.prevFeed) {
        qc.setQueryData(queryKeys.familyExpensesFeed(memberId), ctx.prevFeed);
      }
    },
    onSuccess: (created) => {
      const key = queryKeys.familyExpenses(memberId);
      qc.setQueryData<FamilyExpense[]>(key, (old) => {
        const list = old || [];
        const withoutTemp = list.filter((item) => item.id > 0);
        return [created, ...withoutTemp].sort((a, b) => b.date.localeCompare(a.date));
      });
      void qc.invalidateQueries({ queryKey: queryKeys.familyExpensesFeed(memberId) });
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useDeleteExpenseMutation(memberId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => expenseApi.delete(id),
    onMutate: async (id) => {
      const key = queryKeys.familyExpenses(memberId);
      const feedKey = queryKeys.familyExpensesFeed(memberId);
      await qc.cancelQueries({ queryKey: key });
      await qc.cancelQueries({ queryKey: feedKey });
      const prev = qc.getQueryData<FamilyExpense[]>(key);
      const prevFeed = qc.getQueryData<FamilyExpenseFeed>(feedKey);
      qc.setQueryData<FamilyExpense[]>(key, (old) => (old || []).filter((e) => e.id !== id));
      if (prevFeed) {
        qc.setQueryData<FamilyExpenseFeed>(feedKey, {
          ...prevFeed,
          manual_expenses: prevFeed.manual_expenses.filter((e) => e.id !== id),
        });
      }
      return { prev, prevFeed };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.familyExpenses(memberId), ctx.prev);
      }
      if (ctx?.prevFeed) {
        qc.setQueryData(queryKeys.familyExpensesFeed(memberId), ctx.prevFeed);
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.familyExpensesFeed(memberId) });
    },
  });
}

export function useSaveBusinessRecordMutation(bizId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      recordId?: number | null;
      business_id: number;
      date: string;
      cost: number;
      revenue: number;
      expenses: number;
      custom_data: Record<string, any>;
    }) => {
      const { recordId, ...body } = payload;
      return recordId ? businessApi.updateRecord(recordId, body) : businessApi.saveRecord(body);
    },
    onSuccess: (updated) => {
      const key = queryKeys.businessRecords(bizId);
      qc.setQueryData<BusinessRecord[]>(key, (old) => {
        const prev = old || [];
        const idx = prev.findIndex((r) => r.id === updated.id || r.date === updated.date);
        if (idx > -1) {
          const copy = [...prev];
          copy[idx] = updated;
          return copy.sort((a, b) => b.date.localeCompare(a.date));
        }
        return [updated, ...prev].sort((a, b) => b.date.localeCompare(a.date));
      });
    },
  });
}

export function useDeleteBusinessRecordMutation(bizId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (recordId: number) => businessApi.deleteRecord(recordId),
    onMutate: async (recordId) => {
      const key = queryKeys.businessRecords(bizId);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<BusinessRecord[]>(key);
      qc.setQueryData<BusinessRecord[]>(key, (old) => (old || []).filter((r) => r.id !== recordId));
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.businessRecords(bizId), ctx.prev);
      }
    },
  });
}

export function useSaveInvestmentMutation(bizId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      business_id: number;
      person_name: string;
      date: string;
      amount: number;
      type: 'INVESTMENT' | 'WITHDRAWAL';
    }) => businessApi.saveInvestment(payload),
    onSuccess: (created) => {
      const key = queryKeys.businessInvestments(bizId);
      qc.setQueryData<BusinessInvestment[]>(key, (old) =>
        [created, ...(old || [])].sort((a, b) => b.date.localeCompare(a.date))
      );
    },
  });
}

export function useDeleteInvestmentMutation(bizId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invId: number) => businessApi.deleteInvestment(invId),
    onMutate: async (invId) => {
      const key = queryKeys.businessInvestments(bizId);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<BusinessInvestment[]>(key);
      qc.setQueryData<BusinessInvestment[]>(key, (old) => (old || []).filter((i) => i.id !== invId));
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.businessInvestments(bizId), ctx.prev);
      }
    },
  });
}

export function useCreateBusinessMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; description?: string; manager_id?: number }) =>
      businessApi.create(payload.name, payload.description, payload.manager_id),
    onSuccess: (created) => {
      qc.setQueryData<Business[]>(queryKeys.businesses, (old) =>
        [...(old || []), created].sort((a, b) => a.name.localeCompare(b.name))
      );
    },
  });
}

export function useDeleteBusinessMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => businessApi.delete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: queryKeys.businesses });
      const prev = qc.getQueryData<Business[]>(queryKeys.businesses);
      qc.setQueryData<Business[]>(queryKeys.businesses, (old) => (old || []).filter((b) => b.id !== id));
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.businesses, ctx.prev);
      }
    },
  });
}

export function useCreateFamilyMemberMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      name: string;
      allowed_user_ids: number[];
      cashbook_accounts?: string[];
      mention_keywords?: string[];
      opts?: { avatar_color?: string; is_active?: boolean; expense_notify_user_ids?: number[] };
    }) =>
      familyApi.create(
        payload.name,
        payload.allowed_user_ids,
        payload.cashbook_accounts,
        payload.mention_keywords,
        payload.opts
      ),
    onSuccess: (created) => {
      qc.setQueryData<FamilyMember[]>(queryKeys.familyMembers, (old) =>
        [...(old || []), created].sort((a, b) => a.name.localeCompare(b.name))
      );
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
      void qc.invalidateQueries({ queryKey: queryKeys.bhegaExpensesFeed });
    },
  });
}

export function useDeleteFamilyMemberMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => familyApi.delete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: queryKeys.familyMembers });
      const prev = qc.getQueryData<FamilyMember[]>(queryKeys.familyMembers);
      qc.setQueryData<FamilyMember[]>(queryKeys.familyMembers, (old) =>
        (old || []).filter((m) => m.id !== id)
      );
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.familyMembers, ctx.prev);
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.bhegaExpensesFeed });
    },
  });
}

export function useInvalidateConsolidated() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['consolidated'] });
    void qc.invalidateQueries({ queryKey: ['family', 'expensesFeed'] });
  };
}

export function useUpdateConsolidatedAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      accountId: number;
      gujarati_name?: string;
      business_stream?: string;
      display_order?: number;
      is_active?: boolean;
    }) =>
      consolidatedApi.updateAccount(payload.accountId, {
        gujarati_name: payload.gujarati_name,
        business_stream: payload.business_stream,
        display_order: payload.display_order,
        is_active: payload.is_active,
      }),
    onSuccess: (updated) => {
      qc.setQueryData<ConsolidatedAccountRecord[]>(queryKeys.consolidatedAccounts, (old) =>
        (old || []).map((a) => (a.id === updated.id ? updated : a))
      );
      void qc.invalidateQueries({ queryKey: ['consolidated'] });
    },
  });
}
