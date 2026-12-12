import React, { createContext, useContext, useMemo, useState } from 'react'
import type { Api } from '@jellyfin/sdk'
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import {
  createJellyfinApi,
  DEFAULT_SERVER_URL,
  normalizeServerUrl,
} from '@/lib/jellyfin'

interface AuthSession {
  serverUrl: string
  accessToken: string
  userId: string
  username: string
}

interface AuthContextValue {
  session: AuthSession | null
  api: Api | null
  isAuthenticated: boolean
  login: (serverUrl: string, username: string, password: string) => Promise<void>
  logout: () => void
}

const STORAGE_KEY = 'fluoresce_auth_session'

const AuthContext = createContext<AuthContextValue | null>(null)

function loadStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthSession
    if (parsed.serverUrl && parsed.accessToken && parsed.userId) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(loadStoredSession)

  const api = useMemo(() => {
    if (!session) return null
    return createJellyfinApi(session.serverUrl, session.accessToken)
  }, [session])

  const login = async (serverUrl: string, username: string, password: string) => {
    const normalized = normalizeServerUrl(serverUrl || DEFAULT_SERVER_URL)
    const client = createJellyfinApi(normalized)
    const authApi = getAuthenticationApi(client)

    const response = await authApi.authenticateUserByName({
      authenticateUserByName: {
        Username: username,
        Pw: password,
      },
    })

    const accessToken = response.data.AccessToken
    const userId = response.data.User?.Id
    const resolvedName = response.data.User?.Name || username

    if (!accessToken || !userId) {
      throw new Error('Jellyfin 未返回有效的登录凭证')
    }

    const nextSession: AuthSession = {
      serverUrl: normalized,
      accessToken,
      userId,
      username: resolvedName,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession))
    setSession(nextSession)
  }

  const logout = () => {
    localStorage.removeItem(STORAGE_KEY)
    setSession(null)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        api,
        isAuthenticated: Boolean(session && api),
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}
