import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { OverlayStackProvider } from './context/OverlayStackContext';
import { queryClient } from './lib/queryClient';
import AppShell from './components/layout/AppShell';
import { PageSkeleton } from './components/ui/Skeleton';
import LoginPage from './pages/LoginPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'));
const BusinessPage = lazy(() => import('./pages/BusinessPage'));
const ConsolidatedLedgerPage = lazy(() => import('./pages/ConsolidatedLedgerPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ padding: 24, maxWidth: 1360, margin: '0 auto', width: '100%' }}>
        <PageSkeleton cards={4} rows={5} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton cards={4} rows={6} />}>{children}</Suspense>
    </AppShell>
  );
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ padding: 24, maxWidth: 480, margin: '64px auto', width: '100%' }}>
        <PageSkeleton cards={2} rows={3} />
      </div>
    );
  }
  if (user) return <Navigate to="/dashboard" replace />;

  return <>{children}</>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <LanguageProvider>
          <BrowserRouter>
            <AuthProvider>
              <OverlayStackProvider>
                <ToastProvider>
                  <Routes>
                  <Route
                    path="/login"
                    element={
                      <PublicRoute>
                        <LoginPage />
                      </PublicRoute>
                    }
                  />
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <DashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard/expenses"
                    element={
                      <ProtectedRoute>
                        <ExpensesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard/business"
                    element={
                      <ProtectedRoute>
                        <BusinessPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard/consolidated"
                    element={
                      <ProtectedRoute>
                        <ConsolidatedLedgerPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard/admin"
                    element={
                      <ProtectedRoute>
                        <AdminPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/dashboard/admin/:section"
                    element={
                      <ProtectedRoute>
                        <AdminPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute>
                        <AdminPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/:section"
                    element={
                      <ProtectedRoute>
                        <AdminPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                  </Routes>
                </ToastProvider>
              </OverlayStackProvider>
            </AuthProvider>
          </BrowserRouter>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
