import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  authApi,
  familyApi,
  expenseApi,
  businessApi,
  consolidatedApi,
  type FamilyMember,
  type FamilyExpense,
  type Business,
  type BusinessRecord,
  type BusinessInvestment,
  type ConsolidatedAccountRecord,
} from '../api';
import { queryClient, queryKeys } from '../lib/queryClient';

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
    queryKey: queryKeys.consolidatedSummary('default'),
    queryFn: () => consolidatedApi.getSummary(),
  });
}

export function prefetchMemberExpenses(memberId: number) {
  void queryClient.prefetchQuery({
    queryKey: queryKeys.familyExpenses(memberId),
    queryFn: () => expenseApi.listByMember(memberId),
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
    queryKey: queryKeys.consolidatedSummary('default'),
    queryFn: () => consolidatedApi.getSummary(),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.consolidatedTree,
    queryFn: () => consolidatedApi.getAccountsTree(),
  });
}

export function prefetchAccountStatement(account: string) {
  if (!account) return;
  void queryClient.prefetchQuery({
    queryKey: queryKeys.accountStatement(account, ''),
    queryFn: () => consolidatedApi.getAccountStatement(account),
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

export function useFamilyMembersQuery() {
  return useQuery({
    queryKey: queryKeys.familyMembers,
    queryFn: () => familyApi.list(),
  });
}

export function useFamilyExpensesQuery(memberId: number | null) {
  return useQuery({
    queryKey: queryKeys.familyExpenses(memberId ?? 0),
    queryFn: () => expenseApi.listByMember(memberId!),
    enabled: Boolean(memberId),
  });
}

export function useBusinessesQuery() {
  return useQuery({
    queryKey: queryKeys.businesses,
    queryFn: () => businessApi.list(),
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

export function useConsolidatedSummaryQuery() {
  return useQuery({
    queryKey: queryKeys.consolidatedSummary('default'),
    queryFn: () => consolidatedApi.getSummary(),
  });
}

export function useConsolidatedTreeQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.consolidatedTree,
    queryFn: () => consolidatedApi.getAccountsTree(),
    enabled,
  });
}

export function useBalanceSheetQuery(asOfDate: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.balanceSheet(asOfDate),
    queryFn: () => consolidatedApi.getBalanceSheet(asOfDate),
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

export function useAccountStatementQuery(account: string | null) {
  return useQuery({
    queryKey: queryKeys.accountStatement(account ?? '', ''),
    queryFn: () => consolidatedApi.getAccountStatement(account!),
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

// ═══════════════════════════════════════════════════════════════
// OPTIMISTIC MUTATIONS WITH ROLLBACK & TARGETED INVALIDATION
// ═══════════════════════════════════════════════════════════════

export function useCreateExpenseMutation(memberId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      family_member_id: number;
      amount: number;
      category: string;
      description?: string;
      date?: string;
    }) => expenseApi.create(payload),
    onMutate: async (payload) => {
      const key = queryKeys.familyExpenses(memberId);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<FamilyExpense[]>(key);
      const optimistic: FamilyExpense = {
        id: -Date.now(),
        family_member_id: payload.family_member_id,
        amount: payload.amount,
        category: payload.category,
        description: payload.description || null,
        date: payload.date || new Date().toISOString().split('T')[0],
        added_by: null,
        created_at: new Date().toISOString(),
      };
      qc.setQueryData<FamilyExpense[]>(key, (old) => [optimistic, ...(old || [])]);
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.familyExpenses(memberId), ctx.prev);
      }
    },
    onSuccess: (created) => {
      const key = queryKeys.familyExpenses(memberId);
      qc.setQueryData<FamilyExpense[]>(key, (old) => {
        const list = old || [];
        const withoutTemp = list.filter((item) => item.id > 0);
        return [created, ...withoutTemp].sort((a, b) => b.date.localeCompare(a.date));
      });
    },
  });
}

export function useDeleteExpenseMutation(memberId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => expenseApi.delete(id),
    onMutate: async (id) => {
      const key = queryKeys.familyExpenses(memberId);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<FamilyExpense[]>(key);
      qc.setQueryData<FamilyExpense[]>(key, (old) => (old || []).filter((e) => e.id !== id));
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.familyExpenses(memberId), ctx.prev);
      }
    },
  });
}

export function useSaveBusinessRecordMutation(bizId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      business_id: number;
      date: string;
      cost: number;
      revenue: number;
      expenses: number;
      custom_data: Record<string, any>;
    }) => businessApi.saveRecord(payload),
    onSuccess: (updated) => {
      const key = queryKeys.businessRecords(bizId);
      qc.setQueryData<BusinessRecord[]>(key, (old) => {
        const prev = old || [];
        const idx = prev.findIndex((r) => r.date === updated.date || r.id === updated.id);
        if (idx > -1) {
          const copy = [...prev];
          copy[idx] = updated;
          return copy;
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
    mutationFn: (payload: { name: string; allowed_user_ids: number[] }) =>
      familyApi.create(payload.name, payload.allowed_user_ids),
    onSuccess: (created) => {
      qc.setQueryData<FamilyMember[]>(queryKeys.familyMembers, (old) =>
        [...(old || []), created].sort((a, b) => a.name.localeCompare(b.name))
      );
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
  });
}

export function useInvalidateConsolidated() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['consolidated'] });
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
