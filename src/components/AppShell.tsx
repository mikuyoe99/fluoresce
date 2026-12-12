import React, { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api'
import {
  Film,
  Folder,
  Home,
  LogOut,
  Menu,
  Search,
  Sparkles,
  Tv,
  X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

function getLibraryIcon(collectionType?: string | null) {
  switch (collectionType) {
    case 'movies':
      return Film
    case 'tvshows':
      return Tv
    default:
      return Folder
  }
}

export function AppShell() {
  const { api, session, logout } = useAuth()
  const navigate = useNavigate()
  const [searchTerm, setSearchTerm] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const { data: views } = useQuery({
    queryKey: ['user-views', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getUserViewApi(api!).getUserViews({
        userId: session!.userId,
      })
      return res.data.Items || []
    },
  })

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchTerm.trim()
    if (!q) return
    navigate(`/search?q=${encodeURIComponent(q)}`)
    setMobileMenuOpen(false)
  }

  const navContent = (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link
        to="/"
        className="flex items-center gap-2.5 px-2 text-lg font-semibold tracking-tight"
        onClick={() => setMobileMenuOpen(false)}
      >
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <Sparkles className="size-4" />
        </div>
        <span>Fluoresce</span>
      </Link>

      <div className="flex flex-col gap-1">
        <p className="px-2 pb-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">
          发现
        </p>
        <NavLink
          to="/"
          end
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-primary/15 text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )
          }
        >
          <Home className="size-4" />
          首页
        </NavLink>
      </div>

      {views && views.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="px-2 pb-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">
            媒体库
          </p>
          {views.map((view) => {
            const Icon = getLibraryIcon(view.CollectionType)
            return (
              <NavLink
                key={view.Id}
                to={`/library/${view.Id}`}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )
                }
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{view.Name}</span>
              </NavLink>
            )
          })}
        </div>
      ) : null}

      <div className="mt-auto border-t border-border/70 pt-4">
        <div className="mb-3 px-2">
          <p className="truncate text-sm font-medium text-foreground">
            {session?.username}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {session?.serverUrl}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-muted-foreground hover:text-destructive"
          onClick={logout}
        >
          <LogOut className="size-4" />
          退出登录
        </Button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-border/70 bg-card/40 lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          {navContent}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r border-border bg-card">
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-3 right-3"
              onClick={() => setMobileMenuOpen(false)}
            >
              <X className="size-4" />
            </Button>
            {navContent}
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/60 bg-background/80 px-4 backdrop-blur-md lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu className="size-5" />
          </Button>

          <form onSubmit={handleSearch} className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索电影、剧集、演员..."
              className="pl-9 bg-card/60"
            />
          </form>
        </header>

        <main className="flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
