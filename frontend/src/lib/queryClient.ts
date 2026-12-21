import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000, // 1 minute fresh window
      gcTime: 15 * 60 * 1000, // 15 minutes in memory
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: 0,
    },
  },
});

export const queryKeys = {
  me: ['auth', 'me'] as const,
  users: ['users'] as const,
  familyMembers: ['family', 'members'] as const,
  familyExpenses: (memberId: number) => ['family', 'expenses', memberId] as const,
  familyExpensesFeed: (memberId: number) => ['family', 'expensesFeed', memberId] as const,
  bhegaExpensesFeed: ['family', 'expensesFeed', 'bhega'] as const,
  notifications: ['notifications'] as const,
  financialYears: ['financialYears'] as const,
  adminOverview: ['admin', 'overview'] as const,
  adminAuditLogs: (paramsKey = 'all') => ['admin', 'auditLogs', paramsKey] as const,
  adminNotifications: ['admin', 'notifications'] as const,
  consolidatedBatches: ['consolidated', 'batches'] as const,
  businesses: ['businesses'] as const,
  businessRecords: (bizId: number) => ['businesses', bizId, 'records'] as const,
  businessInvestments: (bizId: number) => ['businesses', bizId, 'investments'] as const,
  consolidatedSummary: (paramsKey = 'default') => ['consolidated', 'summary', paramsKey] as const,
  consolidatedTree: (startDate = '', endDate = '') =>
    ['consolidated', 'tree', startDate, endDate] as const,
  balanceSheet: (startDate = '', endDate = '') =>
    ['consolidated', 'balanceSheet', startDate, endDate] as const,
  incomeStatement: (startDate: string, endDate: string) =>
    ['consolidated', 'incomeStatement', startDate, endDate] as const,
  accountStatement: (account: string, search = '', startDate = '', endDate = '') =>
    ['consolidated', 'accountStatement', account, search, startDate, endDate] as const,
  consolidatedAccounts: ['consolidated', 'accounts'] as const,
};
