import React, { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getGenreApi } from '@jellyfin/sdk/lib/utils/api/genre-api'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getPersonApi } from '@jellyfin/sdk/lib/utils/api/person-api'
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api'
import { ItemSortBy } from '@jellyfin/sdk/lib/generated-client/models'
import {
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronRight,
  Dices,
  Download,
  Eye,
  EyeOff,
  Film,
  Folder,
  Globe,
  HardDrive,
  Home,
  ListVideo,
  Loader2,
  Lock,
  LogOut,
  Magnet,
  Menu,
  Play,
  PlayCircle,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Tv,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePreferences, type ThemePreset } from '@/contexts/PreferencesContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CommandPalette } from '@/components/CommandPalette'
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
  const queryClient = useQueryClient()
  const [autoScraping, setAutoScraping] = useState(false)
  const [autoScrapeMsg, setAutoScrapeMsg] = useState<string | null>(null)

  const handleOneClickAutoScrape = async () => {
    if (!session || autoScraping) return
    setAutoScraping(true)
    setAutoScrapeMsg('正在遍历未刮削影片...')
    try {
      const res = await fetch('/api/scrape/auto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
        }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        setAutoScrapeMsg(data.error || '刮削失败')
      } else {
        const doneCount = data.updated ?? data.processed ?? data.count ?? ''
        setAutoScrapeMsg(
          doneCount !== ''
            ? `遍历刮削完成（处理 ${doneCount} 部）`
            : '遍历刮削完成！',
        )
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['library-items'] }),
          queryClient.invalidateQueries({ queryKey: ['latest-items'] }),
          queryClient.invalidateQueries({ queryKey: ['browse-items'] }),
          queryClient.invalidateQueries({ queryKey: ['sidebar-genres'] }),
          queryClient.invalidateQueries({ queryKey: ['sidebar-actors'] }),
        ])
      }
    } catch {
      setAutoScrapeMsg('连接后端刮削服务失败')
    } finally {
      setAutoScraping(false)
      window.setTimeout(() => setAutoScrapeMsg(null), 4000)
    }
  }
  const {
    theme,
    setTheme,
    privacyBlur,
    togglePrivacyBlur,
    watchQueue,
    removeFromQueue,
    clearQueue,
    pinCode,
    setPinCode,
    isLocked,
    lockApp,
    unlockApp,
  } = usePreferences()
  const navigate = useNavigate()
  const [searchTerm, setSearchTerm] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  const [pinModalOpen, setPinModalOpen] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [unlockInput, setUnlockInput] = useState('')
  const [unlockError, setUnlockError] = useState(false)
  const [openMenu, setOpenMenu] = useState<
    'tags' | 'actors' | 'months' | 'studios' | 'other' | 'resources' | null
  >('resources')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        togglePrivacyBlur()
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        if (pinCode) lockApp()
        else setPinModalOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [togglePrivacyBlur, pinCode, lockApp])

  const handleRandomPick = async () => {
    if (!api || !session?.userId) return
    const res = await getLibraryApi(api).getItems({
      userId: session.userId,
      recursive: true,
      includeItemTypes: ['Movie', 'Series', 'Video'],
      sortBy: [ItemSortBy.Random],
      limit: 1,
    })
    const picked = res.data.Items?.[0]
    if (picked?.Id) {
      navigate(`/item/${picked.Id}`)
    }
  }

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

  const { data: genres } = useQuery({
    queryKey: ['sidebar-genres', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getGenreApi(api!).getGenres({
        userId: session!.userId,
        limit: 16,
      })
      return res.data.Items || []
    },
  })

  const { data: actors } = useQuery({
    queryKey: ['sidebar-actors', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getPersonApi(api!).getPersons({
        userId: session!.userId,
        personTypes: ['Actor'],
        limit: 16,
      })
      return res.data.Items || []
    },
  })

  const { data: months } = useQuery({
    queryKey: ['sidebar-months', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        recursive: true,
        includeItemTypes: ['Movie', 'Series', 'Video'],
        limit: 500,
      })
      const counts = new Map<string, number>()
      for (const it of res.data.Items || []) {
        const rawDate = it.PremiereDate || it.DateCreated
        if (!rawDate) continue
        const ym = rawDate.slice(0, 7)
        if (/^\d{4}-\d{2}$/.test(ym)) {
          counts.set(ym, (counts.get(ym) || 0) + 1)
        }
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .slice(0, 18)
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
        <NavLink
          to="/stats"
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
          <BarChart3 className="size-4" />
          片库数据看板
        </NavLink>
        <NavLink
          to="/health"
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
          <HardDrive className="size-4" />
          重复片源体检
        </NavLink>
        <NavLink
          to="/remote"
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
          <Smartphone className="size-4" />
          局域网遥控器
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

      {/* Resource Center Submenu */}
      <div className="flex flex-col gap-1">
        <p className="px-2 pb-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">
          资源中心
        </p>

        <button
          type="button"
          onClick={() =>
            setOpenMenu(openMenu === 'resources' ? null : 'resources')
          }
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Globe className="size-4" />
            资源站点
          </span>
          {openMenu === 'resources' ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        {openMenu === 'resources' ? (
          <div className="ml-4 flex flex-col gap-0.5 border-l border-border/60 pl-2.5">
            <Link
              to="/resources?site=missav"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Globe className="size-3.5" />
              MissAV
            </Link>
            <Link
              to="/resources?site=torrentkitty"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Magnet className="size-3.5" />
              TorrentKitty
            </Link>
            <Link
              to="/scraper"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Wand2 className="size-3.5" />
              批量刮削
            </Link>
            <Link
              to="/downloads"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Download className="size-3.5" />
              内置下载中心
            </Link>
            <Link
              to="/youtube"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <PlayCircle className="size-3.5" />
              YouTube 影院
            </Link>
          </div>
        ) : null}
      </div>

      {/* Secondary Menus: Category Tags, Actors & Others */}
      <div className="flex flex-col gap-1">
        <p className="px-2 pb-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">
          分类导航
        </p>

        {/* Submenu 1: Category Tags */}
        <button
          type="button"
          onClick={() => setOpenMenu(openMenu === 'tags' ? null : 'tags')}
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Tag className="size-4" />
            分类标签
          </span>
          {openMenu === 'tags' ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        {openMenu === 'tags' ? (
          <div className="ml-4 flex flex-col gap-0.5 border-l border-border/60 pl-2.5">
            <Link
              to="/browse"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              全部标签视图
            </Link>
            {genres?.map((g) => (
              <Link
                key={g.Id || g.Name}
                to={`/browse?genre=${encodeURIComponent(g.Name || '')}`}
                onClick={() => setMobileMenuOpen(false)}
                className="truncate rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {g.Name}
              </Link>
            ))}
          </div>
        ) : null}

        {/* Submenu 2: Actors / Actresses */}
        <button
          type="button"
          onClick={() => setOpenMenu(openMenu === 'actors' ? null : 'actors')}
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <UserCheck className="size-4" />
            女优 / 演员
          </span>
          {openMenu === 'actors' ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        {openMenu === 'actors' ? (
          <div className="ml-4 flex flex-col gap-0.5 border-l border-border/60 pl-2.5">
            {actors && actors.length > 0 ? (
              actors.map((a) => (
                <Link
                  key={a.Id || a.Name}
                  to={`/browse?person=${encodeURIComponent(a.Name || '')}`}
                  onClick={() => setMobileMenuOpen(false)}
                  className="truncate rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  {a.Name}
                </Link>
              ))
            ) : (
              <span className="px-2 py-1.5 text-xs text-muted-foreground/70">
                暂无演员标签
              </span>
            )}
          </div>
        ) : null}

        {/* Submenu 2.5: Monthly Dates */}
        <button
          type="button"
          onClick={() => setOpenMenu(openMenu === 'months' ? null : 'months')}
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Calendar className="size-4" />
            按月日期
          </span>
          {openMenu === 'months' ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        {openMenu === 'months' ? (
          <div className="ml-4 flex flex-col gap-0.5 border-l border-border/60 pl-2.5">
            {months && months.length > 0 ? (
              months.map(([ym, count]) => (
                <Link
                  key={ym}
                  to={`/browse?month=${encodeURIComponent(ym)}`}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <span>{ym}</span>
                  <span className="text-[10px] opacity-70">{count}</span>
                </Link>
              ))
            ) : (
              <span className="px-2 py-1.5 text-xs text-muted-foreground/70">
                暂无日期数据
              </span>
            )}
          </div>
        ) : null}

        {/* Submenu 2.6: Studios / Makers */}
        <button
          type="button"
          onClick={() => setOpenMenu(openMenu === 'studios' ? null : 'studios')}
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Film className="size-4" />
            厂牌 / 片商
          </span>
          {openMenu === 'studios' ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        {openMenu === 'studios' ? (
          <div className="ml-4 flex flex-col gap-0.5 border-l border-border/60 pl-2.5">
            {[
              'S1',
              'IdeaPocket',
              'Moodyz',
              'SOD',
              'Prestige',
              'FALENO',
              'kawaii*',
              'Madonna',
              'Premium',
              'FC2',
            ].map((st) => (
              <Link
                key={st}
                to={`/browse?studio=${encodeURIComponent(st)}`}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {st}
              </Link>
            ))}
          </div>
        ) : null}

        {/* Submenu 3: Others */}
        <button
          type="button"
          onClick={() => setOpenMenu(openMenu === 'other' ? null : 'other')}
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Sparkles className="size-4" />
            其他筛选
          </span>
          {openMenu === 'other' ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
        {openMenu === 'other' ? (
          <div className="ml-4 flex flex-col gap-0.5 border-l border-border/60 pl-2.5">
            <Link
              to="/browse?filter=topRated"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              高分精选
            </Link>
            <Link
              to="/browse?filter=unplayed"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              未观看
            </Link>
          </div>
        ) : null}
      </div>

      <div className="mt-auto border-t border-border/70 pt-4 space-y-1">
        <NavLink
          to="/scraper"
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
          <Wand2 className="size-4" />
          刮削与资源
        </NavLink>
        <NavLink
          to="/admin"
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
          <ShieldCheck className="size-4" />
          后台管理
        </NavLink>
        <NavLink
          to="/companion"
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
          <Sparkles className="size-4" />
          看板娘配置
        </NavLink>

        <div className="px-2 pt-2">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">
              主题配色
            </span>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'violet', label: '极光紫', color: 'bg-indigo-500' },
                  { id: 'cyan', label: '赛博青', color: 'bg-cyan-400' },
                  { id: 'sakura', label: '樱花粉', color: 'bg-pink-400' },
                  { id: 'gold', label: '暗夜金', color: 'bg-amber-400' },
                ] as { id: ThemePreset; label: string; color: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  title={t.label}
                  onClick={() => setTheme(t.id)}
                  className={`size-4 rounded-full ${t.color} transition-transform cursor-pointer ${
                    theme === t.id
                      ? 'scale-125 ring-2 ring-white ring-offset-1 ring-offset-background'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>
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

          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={autoScraping}
              onClick={() => void handleOneClickAutoScrape()}
              title="自动遍历媒体库中未刮削的影片并补全封面与元数据"
              className="gap-1.5 text-xs"
            >
              {autoScraping ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Wand2 className="size-3.5 text-primary" />
              )}
              <span className="hidden sm:inline">
                {autoScraping ? '刮削中...' : '一键刮削'}
              </span>
            </Button>

            {autoScrapeMsg ? (
              <span className="hidden text-xs text-primary xl:inline">
                {autoScrapeMsg}
              </span>
            ) : null}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleRandomPick()}
              title="随机抽一部（今天看什么）"
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <Dices className="size-4" />
              <span className="hidden md:inline">随机看</span>
            </Button>

            <Button
              variant={privacyBlur ? 'default' : 'ghost'}
              size="sm"
              onClick={togglePrivacyBlur}
              title="隐私模糊模式 (Ctrl+Shift+B)"
              className="gap-1.5 text-xs"
            >
              {privacyBlur ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
              <span className="hidden md:inline">
                {privacyBlur ? '隐私中' : '隐私'}
              </span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (pinCode) lockApp()
                else setPinModalOpen(true)
              }}
              title={pinCode ? '锁定界面 (Ctrl+Shift+L)' : '设置 4 位 PIN 隐私锁'}
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <Lock className="size-4" />
              <span className="hidden md:inline">
                {pinCode ? '锁屏' : 'PIN锁'}
              </span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setQueueOpen(true)}
              title="稍后观看队列"
              className="relative gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <ListVideo className="size-4" />
              <span className="hidden md:inline">队列</span>
              {watchQueue.length > 0 ? (
                <span className="rounded-full bg-primary px-1.5 py-0.2 text-[10px] text-primary-foreground">
                  {watchQueue.length}
                </span>
              ) : null}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setCommandOpen(true)}
              className="hidden gap-2 text-xs text-muted-foreground sm:inline-flex"
            >
              <Search className="size-3.5" />
              快速搜索
              <kbd className="rounded border border-border px-1.5 py-0.5 text-[10px]">
                Ctrl K
              </kbd>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>

      {/* Watch Queue Drawer */}
      {queueOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setQueueOpen(false)}
        >
          <aside
            className="flex h-full w-80 flex-col border-l border-border bg-card p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <h2 className="font-semibold">稍后观看队列 ({watchQueue.length})</h2>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setQueueOpen(false)}
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto py-3">
              {watchQueue.length > 0 ? (
                watchQueue.map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/50 p-2.5"
                  >
                    <Link
                      to={`/play/${q.id}?queue=1`}
                      onClick={() => setQueueOpen(false)}
                      className="min-w-0 flex-1 hover:text-primary"
                    >
                      <p className="truncate text-sm font-medium">{q.name}</p>
                      {q.subtitle ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {q.subtitle}
                        </p>
                      ) : null}
                    </Link>
                    <button
                      type="button"
                      onClick={() => removeFromQueue(q.id)}
                      className="rounded p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))
              ) : (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  队列为空，悬浮在影片卡片左上角可点击加入稍后观看。
                </p>
              )}
            </div>

            {watchQueue.length > 0 ? (
              <div className="flex items-center gap-2 border-t border-border/70 pt-3">
                <Button
                  className="flex-1 gap-1.5"
                  onClick={() => {
                    setQueueOpen(false)
                    navigate(`/play/${watchQueue[0].id}?queue=1`)
                  }}
                >
                  <Play className="size-4 fill-current" />
                  连续播放
                </Button>
                <Button variant="outline" onClick={clearQueue}>
                  清空
                </Button>
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />

      {/* Set PIN Modal */}
      {pinModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setPinModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault()
              if (pinInput.trim().length >= 4) {
                setPinCode(pinInput.trim())
                setPinInput('')
                setPinModalOpen(false)
              }
            }}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl"
          >
            <h3 className="text-lg font-semibold">设置隐私 PIN 码</h3>
            <p className="text-xs text-muted-foreground">
              设置 4 位以上数字密码，之后按顶栏「锁屏」或 Ctrl+Shift+L 即可锁定界面。
            </p>
            <Input
              type="password"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="输入 4 位以上 PIN 码..."
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPinModalOpen(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={pinInput.trim().length < 4}>
                保存并启用
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Fullscreen PIN Lock Overlay */}
      {isLocked ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/95 p-4 backdrop-blur-xl">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const ok = unlockApp(unlockInput)
              if (!ok) {
                setUnlockError(true)
                setUnlockInput('')
              } else {
                setUnlockError(false)
                setUnlockInput('')
              }
            }}
            className="w-full max-w-xs space-y-4 rounded-2xl border border-border bg-card p-6 text-center shadow-2xl"
          >
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Lock className="size-6" />
            </div>
            <h2 className="text-lg font-semibold">Fluoresce 已锁定</h2>
            <p className="text-xs text-muted-foreground">
              请输入 PIN 码解锁继续访问
            </p>
            <Input
              type="password"
              autoFocus
              value={unlockInput}
              onChange={(e) => {
                setUnlockInput(e.target.value)
                setUnlockError(false)
              }}
              placeholder="输入 PIN 码"
              className="text-center tracking-widest"
            />
            {unlockError ? (
              <p className="text-xs text-destructive">PIN 码错误，请重试</p>
            ) : null}
            <Button type="submit" className="w-full">
              解锁
            </Button>
          </form>
        </div>
      ) : null}
    </div>
  )
}
