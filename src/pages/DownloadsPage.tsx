import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
  Magnet,
  Pause,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'

interface BtItem {
  infoHash: string
  name: string
  progress: number
  downloadSpeed: number
  uploadSpeed: number
  numPeers: number
  downloaded: number
  length: number
  done: boolean
  paused: boolean
  path: string
}

const SAVE_PATH_KEY = 'fluoresce_bt_save_path'

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let val = bytes
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024
    i++
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function DownloadsPage() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [magnetInput, setMagnetInput] = useState('')
  const [savePath, setSavePath] = useState(
    () => localStorage.getItem(SAVE_PATH_KEY) || '',
  )
  const [adding, setAdding] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [organizeTargetDir, setOrganizeTargetDir] = useState(
    () => localStorage.getItem('fluoresce_organize_target') || '',
  )
  const [organizePreview, setOrganizePreview] = useState<
    Array<{ sourcePath: string; originalName: string; cleanName: string }>
  >([])
  const [organizing, setOrganizing] = useState(false)
  const [organizeMsg, setOrganizeMsg] = useState<string | null>(null)

  const handleOrganizePreview = async () => {
    setOrganizeMsg(null)
    const res = await fetch('/api/files/organize-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceDir: savePath.trim() || undefined,
      }),
    })
    const data = await res.json()
    setOrganizePreview(data.items || [])
    if (!data.items || data.items.length === 0) {
      setOrganizeMsg('当前下载目录未发现视频文件。')
    }
  }

  const handleOrganizeApply = async () => {
    if (organizePreview.length === 0) return
    setOrganizing(true)
    setOrganizeMsg(null)
    try {
      const res = await fetch('/api/files/organize-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: organizePreview,
          targetDir: organizeTargetDir.trim() || savePath.trim() || undefined,
          jellyfinUrl: session?.serverUrl,
          jellyfinToken: session?.accessToken,
        }),
      })
      const data = await res.json()
      if (data.ok) {
        setOrganizeMsg(`已清洗并归档 ${data.moved} 个视频文件，并已触发 Jellyfin 扫库！`)
        setOrganizePreview([])
      }
    } finally {
      setOrganizing(false)
    }
  }

  const { data } = useQuery({
    queryKey: ['bt-downloads'],
    refetchInterval: 2_000,
    queryFn: async () => {
      const res = await fetch('/api/bt/list')
      return (await res.json()) as { items: BtItem[]; defaultPath: string }
    },
  })

  const items = data?.items || []
  const effectiveDefaultPath = data?.defaultPath || ''

  const handleSavePathChange = (val: string) => {
    setSavePath(val)
    localStorage.setItem(SAVE_PATH_KEY, val)
  }

  const handleAddMagnet = async (e: React.FormEvent) => {
    e.preventDefault()
    const lines = magnetInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length === 0) return

    setAdding(true)
    setStatusMsg(null)
    try {
      for (const uri of lines) {
        await fetch('/api/bt/add', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            magnet: uri,
            downloadPath: savePath.trim() || undefined,
            jellyfinUrl: session?.serverUrl,
            jellyfinToken: session?.accessToken,
          }),
        })
      }
      setMagnetInput('')
      setStatusMsg(`已添加 ${lines.length} 个下载任务，完成后将自动通知 Jellyfin 扫库！`)
      await queryClient.invalidateQueries({ queryKey: ['bt-downloads'] })
    } finally {
      setAdding(false)
    }
  }

  const callBtAction = async (
    endpoint: '/api/bt/pause' | '/api/bt/resume' | '/api/bt/remove',
    infoHash: string,
  ) => {
    await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ infoHash }),
    })
    await queryClient.invalidateQueries({ queryKey: ['bt-downloads'] })
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">内置下载中心</h1>
        <p className="text-sm text-muted-foreground">
          无需打开迅雷，直接粘贴磁力链接即可由本地服务下载，完成后自动触发 Jellyfin 扫库
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Magnet className="size-4 text-primary" />
            新建磁力下载任务
          </CardTitle>
          <CardDescription>
            支持单条或多行批量粘贴 <code className="text-foreground">magnet:?xt=...</code> 链接
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={handleAddMagnet} className="space-y-3">
            <textarea
              value={magnetInput}
              onChange={(e) => setMagnetInput(e.target.value)}
              rows={3}
              placeholder="在此粘贴 magnet:?xt=urn:btih:... 磁力链接（支持多行）"
              className="w-full rounded-lg border border-input bg-background/60 p-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <FolderOpen className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={savePath}
                  onChange={(e) => handleSavePathChange(e.target.value)}
                  placeholder={`保存目录（默认：${effectiveDefaultPath || '项目 downloads 目录'}）`}
                  className="pl-9"
                />
              </div>
              <Button type="submit" disabled={adding || !magnetInput.trim()}>
                {adding ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
                开始内置下载
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={adding || !magnetInput.trim()}
                onClick={async () => {
                  const first = magnetInput
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .find(Boolean)
                  if (!first) return
                  setAdding(true)
                  try {
                    const res = await fetch('/api/bt/add', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        magnet: first,
                        downloadPath: savePath.trim() || undefined,
                      }),
                    })
                    const d = await res.json()
                    if (d.infoHash) {
                      navigate(`/bt-play/${d.infoHash}`)
                    }
                  } finally {
                    setAdding(false)
                  }
                }}
              >
                <Play className="size-4 fill-current" />
                立即边下边播
              </Button>
            </div>
          </form>

          {statusMsg ? (
            <p className="text-xs text-primary">{statusMsg}</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            下载任务列表 ({items.length})
          </CardTitle>
          <CardDescription>
            当前默认目录：{savePath.trim() || effectiveDefaultPath || '—'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.length > 0 ? (
            items.map((t) => (
              <div
                key={t.infoHash}
                className="space-y-2 rounded-xl border border-border/60 bg-background/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="truncate text-sm font-medium">{t.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {t.path}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/bt-play/${t.infoHash}`)}
                      className="gap-1"
                    >
                      <Play className="size-3.5 fill-current" />
                      边下边播
                    </Button>
                    {t.done ? (
                      <Badge className="gap-1 bg-emerald-500/20 text-emerald-300">
                        <CheckCircle2 className="size-3" />
                        已完成
                      </Badge>
                    ) : t.paused ? (
                      <Badge variant="secondary">已暂停</Badge>
                    ) : (
                      <Badge variant="outline">
                        {formatBytes(t.downloadSpeed)}/s · {t.numPeers} 节点
                      </Badge>
                    )}

                    {!t.done ? (
                      t.paused ? (
                        <Button
                          size="icon"
                          variant="secondary"
                          className="size-8"
                          onClick={() =>
                            void callBtAction('/api/bt/resume', t.infoHash)
                          }
                          title="继续"
                        >
                          <Play className="size-3.5" />
                        </Button>
                      ) : (
                        <Button
                          size="icon"
                          variant="secondary"
                          className="size-8"
                          onClick={() =>
                            void callBtAction('/api/bt/pause', t.infoHash)
                          }
                          title="暂停"
                        >
                          <Pause className="size-3.5" />
                        </Button>
                      )
                    ) : null}

                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        void callBtAction('/api/bt/remove', t.infoHash)
                      }
                      title="移除任务"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      {formatBytes(t.downloaded)} / {formatBytes(t.length)}
                    </span>
                    <span>{t.progress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${t.progress}%` }}
                    />
                  </div>
                </div>
              </div>
            ))
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">
              暂无下载任务，在上方粘贴磁力链接即可开始下载。
            </p>
          )}
        </CardContent>
      </Card>

      {/* File Name Cleaner & Archive Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            下载文件名一键清洗 & 归档入库
          </CardTitle>
          <CardDescription>
            自动去除广告网站前缀、保留标准番号与字幕/4K标识，重命名并移入 Jellyfin 媒体库目录
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              value={organizeTargetDir}
              onChange={(e) => {
                setOrganizeTargetDir(e.target.value)
                localStorage.setItem('fluoresce_organize_target', e.target.value)
              }}
              placeholder="目标媒体库目录（留空则在当前下载目录原地重命名）"
              className="flex-1"
            />
            <Button
              variant="secondary"
              onClick={() => void handleOrganizePreview()}
            >
              扫描并预览清洗结果
            </Button>
            {organizePreview.length > 0 ? (
              <Button
                disabled={organizing}
                onClick={() => void handleOrganizeApply()}
              >
                {organizing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                一键清洗并入库 ({organizePreview.length})
              </Button>
            ) : null}
          </div>

          {organizeMsg ? (
            <p className="text-xs text-primary">{organizeMsg}</p>
          ) : null}

          {organizePreview.length > 0 ? (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {organizePreview.map((item) => (
                <div
                  key={item.sourcePath}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-xs"
                >
                  <span className="truncate text-muted-foreground">
                    {item.originalName}
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-primary" />
                  <span className="font-medium text-foreground">
                    {item.cleanName}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
