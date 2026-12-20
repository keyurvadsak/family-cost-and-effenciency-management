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
  businesses: ['businesses'] as const,
  businessRecords: (bizId: number) => ['businesses', bizId, 'records'] as const,
  businessInvestments: (bizId: number) => ['businesses', bizId, 'investments'] as const,
  consolidatedSummary: (paramsKey = 'default') => ['consolidated', 'summary', paramsKey] as const,
  consolidatedTree: ['consolidated', 'tree'] as const,
  balanceSheet: (asOfDate: string) => ['consolidated', 'balanceSheet', asOfDate] as const,
  incomeStatement: (startDate: string, endDate: string) =>
    ['consolidated', 'incomeStatement', startDate, endDate] as const,
  accountStatement: (account: string, search = '') =>
    ['consolidated', 'accountStatement', account, search] as const,
  consolidatedAccounts: ['consolidated', 'accounts'] as const,
};
