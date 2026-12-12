import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { CheckCircle2, ExternalLink, HardDrive, Trash2 } from 'lucide-react'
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
import { Skeleton } from '@/components/ui/skeleton'

function getGroupKey(item: BaseItemDto): string {
  const source = `${item.OriginalTitle || ''} ${item.Name || ''} ${item.Path || ''}`
  const fc2 = source.match(/FC2[-_\s]?PPV[-_\s]?(\d{5,8})/i)
  if (fc2) return `FC2-PPV-${fc2[1]}`
  const code = source.match(/\b([A-Za-z]{2,6})-(\d{2,6})\b/)
  if (code && !['H264', 'X264', 'H265', 'X265'].includes(code[1].toUpperCase())) {
    return `${code[1].toUpperCase()}-${code[2]}`
  }
  return (item.Name || item.Id || '').trim().toLowerCase()
}

function formatSize(bytes?: number | null): string {
  if (!bytes) return '未知大小'
  const gb = bytes / (1024 * 1024 * 1024)
  if (gb >= 1) return `${gb.toFixed(2)} GB`
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

export function LibraryHealthPage() {
  const { api, session } = useAuth()
  const queryClient = useQueryClient()

  const { data: items, isLoading } = useQuery({
    queryKey: ['health-items', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        recursive: true,
        includeItemTypes: ['Movie', 'Video'],
        fields: ['Path', 'MediaSources'],
        limit: 500,
      })
      return res.data.Items || []
    },
  })

  const duplicateGroups = useMemo(() => {
    const map = new Map<string, BaseItemDto[]>()
    for (const item of items || []) {
      const key = getGroupKey(item)
      if (!key) continue
      const list = map.get(key) || []
      list.push(item)
      map.set(key, list)
    }
    return Array.from(map.entries())
      .filter(([, list]) => list.length > 1)
      .sort((a, b) => b[1].length - a[1].length)
  }, [items])

  const handleDeleteItem = async (itemId: string, name?: string | null) => {
    if (!api) return
    if (
      !window.confirm(
        `确认从 Jellyfin 媒体库删除「${name || itemId}」吗？（注意：若服务器允许删除文件，磁盘文件也会被移除）`,
      )
    ) {
      return
    }
    await getLibraryApi(api).deleteItem({ itemId })
    await queryClient.invalidateQueries({ queryKey: ['health-items'] })
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <HardDrive className="size-6 text-primary" />
          重复片源体检中心
        </h1>
        <p className="text-sm text-muted-foreground">
          自动识别同番号或同片名的重复入库视频，对比大小与路径，快速释放硬盘空间
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
      ) : duplicateGroups.length > 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-amber-300">
            发现 {duplicateGroups.length} 组疑似重复影片：
          </p>
          {duplicateGroups.map(([key, group]) => (
            <Card key={key}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between text-base">
                  <span>{key.toUpperCase()}</span>
                  <Badge variant="secondary">{group.length} 个副本</Badge>
                </CardTitle>
                <CardDescription>对比各副本的分辨率、大小与路径</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {group.map((it) => {
                  const ms = it.MediaSources?.[0]
                  const videoStream = ms?.MediaStreams?.find(
                    (s) => s.Type === 'Video',
                  )
                  return (
                    <div
                      key={it.Id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {it.Name}
                          </span>
                          <Badge variant="outline">{formatSize(ms?.Size)}</Badge>
                          {videoStream?.Width && videoStream?.Height ? (
                            <Badge variant="secondary">
                              {videoStream.Width}×{videoStream.Height}
                            </Badge>
                          ) : null}
                        </div>
                        {it.Path ? (
                          <p className="truncate text-xs text-muted-foreground">
                            {it.Path}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        <Link to={`/item/${it.Id}`}>
                          <Button size="sm" variant="outline">
                            <ExternalLink className="size-3.5" />
                            详情
                          </Button>
                        </Link>
                        {it.Id ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => void handleDeleteItem(it.Id!, it.Name)}
                          >
                            <Trash2 className="size-3.5" />
                            删除
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <CheckCircle2 className="size-10 text-emerald-400" />
            <p className="font-medium">片库非常健康，未发现重复影片！</p>
            <p className="text-xs text-muted-foreground">
              已扫描 {items?.length ?? 0} 部影片
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
