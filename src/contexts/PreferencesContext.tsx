import React, { createContext, useContext, useEffect, useState } from 'react'

export interface QueueItem {
  id: string
  name: string
  subtitle?: string
}

export interface DownloaderConfig {
  type: 'qbittorrent' | 'aria2'
  url: string
  username?: string
  password?: string
  secret?: string
}

export type ThemePreset = 'violet' | 'cyan' | 'sakura' | 'gold'

interface PreferencesContextValue {
  theme: ThemePreset
  setTheme: (theme: ThemePreset) => void
  privacyBlur: boolean
  togglePrivacyBlur: () => void
  watchQueue: QueueItem[]
  addToQueue: (item: QueueItem) => void
  removeFromQueue: (id: string) => void
  clearQueue: () => void
  downloaderConfig: DownloaderConfig
  setDownloaderConfig: (cfg: DownloaderConfig) => void
  pinCode: string
  setPinCode: (pin: string) => void
  isLocked: boolean
  lockApp: () => void
  unlockApp: (pin: string) => boolean
}

const PRIVACY_KEY = 'fluoresce_privacy_blur'
const QUEUE_KEY = 'fluoresce_watch_queue'
const DOWNLOADER_KEY = 'fluoresce_downloader_config'
const PIN_KEY = 'fluoresce_pin_code'
const LOCKED_KEY = 'fluoresce_is_locked'
const THEME_KEY = 'fluoresce_theme_preset'

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreset>(
    () => (localStorage.getItem(THEME_KEY) as ThemePreset) || 'violet',
  )

  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme)
    if (theme === 'violet') {
      document.documentElement.removeAttribute('data-theme')
    } else {
      document.documentElement.setAttribute('data-theme', theme)
    }
  }, [theme])

  const setTheme = (next: ThemePreset) => setThemeState(next)

  const [privacyBlur, setPrivacyBlur] = useState<boolean>(() => {
    return localStorage.getItem(PRIVACY_KEY) === '1'
  })

  const [watchQueue, setWatchQueue] = useState<QueueItem[]>(() => {
    try {
      const raw = localStorage.getItem(QUEUE_KEY)
      return raw ? (JSON.parse(raw) as QueueItem[]) : []
    } catch {
      return []
    }
  })

  const [downloaderConfig, setDownloaderConfigState] = useState<DownloaderConfig>(
    () => {
      try {
        const raw = localStorage.getItem(DOWNLOADER_KEY)
        return raw
          ? (JSON.parse(raw) as DownloaderConfig)
          : { type: 'qbittorrent', url: 'http://127.0.0.1:8080' }
      } catch {
        return { type: 'qbittorrent', url: 'http://127.0.0.1:8080' }
      }
    },
  )

  const [pinCode, setPinCodeState] = useState<string>(
    () => localStorage.getItem(PIN_KEY) || '',
  )
  const [isLocked, setIsLocked] = useState<boolean>(
    () =>
      Boolean(localStorage.getItem(PIN_KEY)) &&
      localStorage.getItem(LOCKED_KEY) === '1',
  )

  const setPinCode = (pin: string) => {
    const clean = pin.trim()
    setPinCodeState(clean)
    if (clean) {
      localStorage.setItem(PIN_KEY, clean)
    } else {
      localStorage.removeItem(PIN_KEY)
      localStorage.removeItem(LOCKED_KEY)
      setIsLocked(false)
    }
  }

  const lockApp = () => {
    if (!pinCode) return
    localStorage.setItem(LOCKED_KEY, '1')
    setIsLocked(true)
  }

  const unlockApp = (attempt: string): boolean => {
    if (attempt === pinCode) {
      localStorage.removeItem(LOCKED_KEY)
      setIsLocked(false)
      return true
    }
    return false
  }

  useEffect(() => {
    localStorage.setItem(PRIVACY_KEY, privacyBlur ? '1' : '0')
  }, [privacyBlur])

  useEffect(() => {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(watchQueue))
  }, [watchQueue])

  const setDownloaderConfig = (cfg: DownloaderConfig) => {
    setDownloaderConfigState(cfg)
    localStorage.setItem(DOWNLOADER_KEY, JSON.stringify(cfg))
  }

  const togglePrivacyBlur = () => setPrivacyBlur((prev) => !prev)

  const addToQueue = (item: QueueItem) => {
    setWatchQueue((prev) => {
      if (prev.some((q) => q.id === item.id)) return prev
      return [...prev, item]
    })
  }

  const removeFromQueue = (id: string) => {
    setWatchQueue((prev) => prev.filter((q) => q.id !== id))
  }

  const clearQueue = () => setWatchQueue([])

  return (
    <PreferencesContext.Provider
      value={{
        theme,
        setTheme,
        privacyBlur,
        togglePrivacyBlur,
        watchQueue,
        addToQueue,
        removeFromQueue,
        clearQueue,
        downloaderConfig,
        setDownloaderConfig,
        pinCode,
        setPinCode,
        isLocked,
        lockApp,
        unlockApp,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  )
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider')
  }
  return ctx
}
