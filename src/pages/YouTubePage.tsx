import React, { useState } from 'react'
import { ExternalLink, Play, PlayCircle, Sparkles, Trash2 } from 'lucide-react'
import { AnimeCompanion } from '@/components/AnimeCompanion'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'

interface YtHistoryItem {
  id: string
  title: string
  addedAt: number
}

const YT_HISTORY_KEY = 'fluoresce_yt_history_v1'

function parseYouTubeId(raw: string): string | null {
  const input = raw.trim()
  if (!input) return null
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) return input

  try {
    const url = new URL(input.startsWith('http') ? input : `https://${input}`)
    if (url.hostname.includes('youtu.be')) {
      const seg = url.pathname.split('/').filter(Boolean)[0]
      if (seg && /^[A-Za-z0-9_-]{11}$/.test(seg)) return seg
    }
    const v = url.searchParams.get('v')
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v

    const parts = url.pathname.split('/').filter(Boolean)
    const idx = parts.findIndex((p) =>
      ['embed', 'shorts', 'live', 'v'].includes(p),
    )
    if (idx !== -1 && parts[idx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[idx + 1])) {
      return parts[idx + 1]
    }
  } catch {
    return null
  }
  return null
}

function loadHistory(): YtHistoryItem[] {
  try {
    const raw = localStorage.getItem(YT_HISTORY_KEY)
    return raw ? (JSON.parse(raw) as YtHistoryItem[]) : []
  } catch {
    return []
  }
}

export function YouTubePage() {
  const [urlInput, setUrlInput] = useState('')
  const [titleInput, setTitleInput] = useState('')
  const [history, setHistory] = useState<YtHistoryItem[]>(loadHistory)
  const [activeId, setActiveId] = useState<string>(
    () => loadHistory()[0]?.id || '',
  )
  const [error, setError] = useState<string | null>(null)
  const [showCompanion, setShowCompanion] = useState(
    () => localStorage.getItem('fluoresce_show_companion') !== '0',
  )

  const handlePlay = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsed = parseYouTubeId(urlInput)
    if (!parsed) {
      setError('未能识别有效的 YouTube 链接或 11 位视频 ID')
      return
    }

    const entry: YtHistoryItem = {
      id: parsed,
      title: titleInput.trim() || `YouTube · ${parsed}`,
      addedAt: Date.now(),
    }
    const next = [entry, ...history.filter((h) => h.id !== parsed)].slice(0, 30)
    setHistory(next)
    localStorage.setItem(YT_HISTORY_KEY, JSON.stringify(next))
    setActiveId(parsed)
    setUrlInput('')
    setTitleInput('')
  }

  const removeHistory = (id: string) => {
    const next = history.filter((h) => h.id !== id)
    setHistory(next)
    localStorage.setItem(YT_HISTORY_KEY, JSON.stringify(next))
    if (activeId === id) {
      setActiveId(next[0]?.id || '')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <PlayCircle className="size-6 text-red-500" />
            YouTube 影院
          </h1>
          <p className="text-sm text-muted-foreground">
            使用官方 Embed 播放（自动继承浏览器 YouTube Premium 免广告体验），搭配 2D 看板娘陪伴观看
          </p>
        </div>

        <Button
          size="sm"
          variant={showCompanion ? 'secondary' : 'outline'}
          onClick={() => {
            const next = !showCompanion
            setShowCompanion(next)
            localStorage.setItem('fluoresce_show_companion', next ? '1' : '0')
          }}
          className="gap-1.5"
        >
          <Sparkles className="size-4" />
          {showCompanion ? '看板娘：开启' : '看板娘：隐藏'}
        </Button>
      </div>

      {/* URL Input */}
      <Card>
        <CardContent className="pt-6">
          <form
            onSubmit={handlePlay}
            className="flex flex-col gap-3 md:flex-row"
          >
            <Input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="粘贴 YouTube 链接（watch?v=... / youtu.be/... / shorts/...）或视频 ID..."
              className="flex-1"
            />
            <Input
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="可选：自定义备注名称"
              className="md:w-56"
            />
            <Button type="submit" className="gap-1.5">
              <Play className="size-4 fill-current" />
              立即播放
            </Button>
          </form>
          {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
        </CardContent>
      </Card>

      {/* Player Area */}
      {activeId ? (
        <Card className="overflow-hidden border-border/80 bg-black">
          <div className="aspect-video w-full">
            <iframe
              key={activeId}
              title={`YouTube ${activeId}`}
              src={`https://www.youtube.com/embed/${activeId}?autoplay=1&rel=0`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
          <div className="flex items-center justify-between border-t border-border/50 bg-card px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              当前播放：{history.find((h) => h.id === activeId)?.title || activeId}
            </span>
            <a
              href={`https://www.youtube.com/watch?v=${activeId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-primary"
            >
              在 YouTube 原页打开
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-14 text-center text-sm text-muted-foreground">
            在上方粘贴任意 YouTube 链接即可在此免广告沉浸式观看。
          </CardContent>
        </Card>
      )}

      {/* History / Saved List */}
      {history.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">最近观看</CardTitle>
            <CardDescription>点击即可快速切换视频</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {history.map((item) => (
              <div
                key={item.id}
                className={`flex items-center gap-3 rounded-xl border p-2.5 transition-colors ${
                  activeId === item.id
                    ? 'border-primary bg-primary/10'
                    : 'border-border/60 bg-background/40 hover:border-primary/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(item.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                >
                  <img
                    src={`https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`}
                    alt={item.title}
                    className="h-14 w-24 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.id}</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => removeHistory(item.id)}
                  className="rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer"
                  title="移除"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {showCompanion ? (
        <AnimeCompanion
          isPlaying={Boolean(activeId)}
          onClose={() => {
            setShowCompanion(false)
            localStorage.setItem('fluoresce_show_companion', '0')
          }}
        />
      ) : null}
    </div>
  )
}
