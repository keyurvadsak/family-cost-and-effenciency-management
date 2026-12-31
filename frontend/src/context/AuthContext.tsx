import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { authApi } from '../api';
import type { User } from '../api';
import { queryClient } from '../lib/queryClient';
import { prefetchAfterLogin } from '../hooks/useLedgerQueries';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const USER_CACHE_KEY = 'family_user_cache';

function readCachedUser(): User | null {
  try {
    const token = localStorage.getItem('family_token');
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!token || !raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const cachedInitial = readCachedUser();
  const [user, setUser] = useState<User | null>(cachedInitial);
  // Only block if we have a token but NO cached user profile yet
  const [loading, setLoading] = useState<boolean>(() => {
    const token = localStorage.getItem('family_token');
    return Boolean(token && !cachedInitial);
  });

  const fetchUser = useCallback(async () => {
    const token = localStorage.getItem('family_token');
    if (!token) {
      localStorage.removeItem(USER_CACHE_KEY);
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const u = await authApi.getCurrentUser();
      setUser(u);
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
      if (window.location.pathname === '/dashboard' || window.location.pathname === '/login') {
        prefetchAfterLogin();
      }
    } catch {
      localStorage.removeItem('family_token');
      localStorage.removeItem(USER_CACHE_KEY);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  const login = useCallback(async (username: string, password: string) => {
    await authApi.login(username, password);
    const u = await authApi.getCurrentUser();
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
    setUser(u);
    prefetchAfterLogin();
  }, []);

  const logout = useCallback(() => {
    authApi.logout();
    localStorage.removeItem(USER_CACHE_KEY);
    queryClient.clear();
    setUser(null);
  }, []);

  const isAdmin = user?.role === 'admin';

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, isAdmin }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
