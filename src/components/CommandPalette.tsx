import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import {
  BarChart3,
  Download,
  Film,
  Globe,
  HardDrive,
  Home,
  Magnet,
  PlayCircle,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Wand2,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { getImageUrl } from '@/lib/jellyfin'
import { Input } from '@/components/ui/input'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const QUICK_ROUTES = [
  { label: '首页', path: '/', icon: Home },
  { label: '分类与标签浏览', path: '/browse', icon: Tag },
  { label: '资源中心 · MissAV', path: '/resources?site=missav', icon: Globe },
  {
    label: '资源中心 · TorrentKitty',
    path: '/resources?site=torrentkitty',
    icon: Magnet,
  },
  { label: '批量刮削中心', path: '/scraper', icon: Wand2 },
  { label: '内置下载中心', path: '/downloads', icon: Download },
  { label: 'YouTube 影院', path: '/youtube', icon: PlayCircle },
  { label: '片库数据看板', path: '/stats', icon: BarChart3 },
  { label: '重复片源体检', path: '/health', icon: HardDrive },
  { label: '局域网遥控器', path: '/remote', icon: Smartphone },
  { label: '看板娘配置', path: '/companion', icon: Sparkles },
  { label: '后台管理', path: '/admin', icon: ShieldCheck },
]

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const { api, session } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 220)
    return () => window.clearTimeout(t)
  }, [query])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setDebouncedQuery('')
    }
  }, [open])

  const { data: items } = useQuery({
    queryKey: ['cmd-search', debouncedQuery, session?.userId],
    enabled: Boolean(open && api && session?.userId && debouncedQuery.length >= 1),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        searchTerm: debouncedQuery,
        recursive: true,
        includeItemTypes: ['Movie', 'Series', 'Episode'],
        limit: 8,
      })
      return res.data.Items || []
    },
  })

  if (!open) return null

  const goTo = (path: string) => {
    onOpenChange(false)
    navigate(path)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-[12vh] backdrop-blur-xs"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onOpenChange(false)
              if (e.key === 'Enter' && items && items[0]?.Id) {
                const first = items[0]
                goTo(
                  first.Type === 'Episode'
                    ? `/play/${first.Id}`
                    : `/item/${first.Id}`,
                )
              }
            }}
            placeholder="输入片名、番号搜索媒体库，或选择快捷页面..."
            className="border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
          />
          <kbd className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {debouncedQuery ? (
            <div className="space-y-1">
              <p className="px-2 py-1 text-[11px] font-medium text-muted-foreground uppercase">
                媒体库匹配
              </p>
              {items && items.length > 0 ? (
                items.map((item) => {
                  const thumb =
                    session && item.ImageTags?.Primary
                      ? getImageUrl(session.serverUrl, item.Id, 'Primary', {
                          maxWidth: 80,
                        })
                      : null
                  const href =
                    item.Type === 'Episode'
                      ? `/play/${item.Id}`
                      : `/item/${item.Id}`
                  return (
                    <button
                      key={item.Id}
                      type="button"
                      onClick={() => goTo(href)}
                      className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent cursor-pointer"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt=""
                          className="h-10 w-7 rounded object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-7 items-center justify-center rounded bg-muted">
                          <Film className="size-3.5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{item.Name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.ProductionYear || item.Type}
                        </p>
                      </div>
                    </button>
                  )
                })
              ) : (
                <p className="px-2.5 py-3 text-xs text-muted-foreground">
                  未找到匹配的媒体，按「批量刮削」或去「资源中心」看看？
                </p>
              )}
            </div>
          ) : null}

          <div className="space-y-1">
            <p className="px-2 py-1 text-[11px] font-medium text-muted-foreground uppercase">
              快捷跳转
            </p>
            {QUICK_ROUTES.map((r) => {
              const Icon = r.icon
              return (
                <button
                  key={r.path}
                  type="button"
                  onClick={() => goTo(r.path)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                >
                  <Icon className="size-4" />
                  <span>{r.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
