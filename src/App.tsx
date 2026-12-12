import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { PreferencesProvider } from '@/contexts/PreferencesContext'
import { AppShell } from '@/components/AppShell'
import { LoginPage } from '@/pages/LoginPage'
import { HomePage } from '@/pages/HomePage'
import { LibraryPage } from '@/pages/LibraryPage'
import { SearchPage } from '@/pages/SearchPage'
import { ItemDetailPage } from '@/pages/ItemDetailPage'
import { PlayerPage } from '@/pages/PlayerPage'
import { AdminPage } from '@/pages/AdminPage'
import { ScraperPage } from '@/pages/ScraperPage'
import { BrowsePage } from '@/pages/BrowsePage'
import { ResourceCenterPage } from '@/pages/ResourceCenterPage'
import { DownloadsPage } from '@/pages/DownloadsPage'
import { StatsPage } from '@/pages/StatsPage'
import { LibraryHealthPage } from '@/pages/LibraryHealthPage'
import { RemotePage } from '@/pages/RemotePage'
import { BtPlayerPage } from '@/pages/BtPlayerPage'
import { CompanionSettingsPage } from '@/pages/CompanionSettingsPage'
import { YouTubePage } from '@/pages/YouTubePage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
    },
  },
})

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth()
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

function AppRoutes() {
  const { isAuthenticated } = useAuth()

  return (
    <Routes>
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/play/:id"
        element={
          <ProtectedRoute>
            <PlayerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/bt-play/:infoHash"
        element={
          <ProtectedRoute>
            <BtPlayerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="library/:id" element={<LibraryPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="item/:id" element={<ItemDetailPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="scraper" element={<ScraperPage />} />
        <Route path="browse" element={<BrowsePage />} />
        <Route path="resources" element={<ResourceCenterPage />} />
        <Route path="downloads" element={<DownloadsPage />} />
        <Route path="stats" element={<StatsPage />} />
        <Route path="health" element={<LibraryHealthPage />} />
        <Route path="remote" element={<RemotePage />} />
        <Route path="companion" element={<CompanionSettingsPage />} />
        <Route path="youtube" element={<YouTubePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PreferencesProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </PreferencesProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
