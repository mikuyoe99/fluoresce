import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import {
  ItemSortBy,
  SortOrder,
  type BaseItemDto,
} from '@jellyfin/sdk/lib/generated-client/models'
import { CheckSquare, Loader2, Tag, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { MediaCard } from '@/components/MediaCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'

type SortOption = 'DateCreated' | 'SortName' | 'CommunityRating'

export function LibraryPage() {
  const { id } = useParams<{ id: string }>()
  const { api, session } = useAuth()
  const queryClient = useQueryClient()
  const [sortBy, setSortBy] = useState<SortOption>('DateCreated')
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [batchActors, setBatchActors] = useState('')
  const [batchGenres, setBatchGenres] = useState('')
  const [batchSaving, setBatchSaving] = useState(false)
  const [batchMsg, setBatchMsg] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['library-items', id, sortBy, session?.userId],
    enabled: Boolean(api && session?.userId && id),
    queryFn: async () => {
      const sortEnum =
        sortBy === 'SortName'
          ? [ItemSortBy.SortName]
          : sortBy === 'CommunityRating'
            ? [ItemSortBy.CommunityRating]
            : [ItemSortBy.DateCreated]

      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        parentId: id,
        recursive: true,
        includeItemTypes: ['Movie', 'Series', 'Video'],
        sortBy: sortEnum,
        sortOrder:
          sortBy === 'SortName'
            ? [SortOrder.Ascending]
            : [SortOrder.Descending],
        limit: 60,
        fields: ['PrimaryImageAspectRatio', 'OriginalTitle', 'Path'],
      })
      return res.data
    },
  })

  const items = data?.Items || []

  const toggleSelect = (item: BaseItemDto) => {
    if (!item.Id) return
    setSelectedIds((prev) =>
      prev.includes(item.Id!)
        ? prev.filter((x) => x !== item.Id)
        : [...prev, item.Id!],
    )
  }

  const handleBatchSave = async () => {
    if (!session || selectedIds.length === 0) return
    const addActors = batchActors
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
    const addGenres = batchGenres
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)

    if (addActors.length === 0 && addGenres.length === 0) return

    setBatchSaving(true)
    setBatchMsg(null)
    try {
      const res = await fetch('/api/jellyfin/batch-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          userId: session.userId,
          itemIds: selectedIds,
          addActors,
          addGenres,
        }),
      })
      const result = await res.json()
      if (result.ok) {
        setBatchMsg(`已成功为 ${result.updated} 部影片补全标签！`)
        setBatchActors('')
        setBatchGenres('')
        setSelectedIds([])
        setSelectionMode(false)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['sidebar-genres'] }),
          queryClient.invalidateQueries({ queryKey: ['sidebar-actors'] }),
          queryClient.invalidateQueries({ queryKey: ['browse-genres'] }),
          queryClient.invalidateQueries({ queryKey: ['browse-actors'] }),
        ])
      }
    } finally {
      setBatchSaving(false)
    }
  }

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">媒体库浏览</h1>
          <p className="text-sm text-muted-foreground">
            共 {data?.TotalRecordCount ?? items.length} 部作品
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={selectionMode ? 'default' : 'outline'}
            onClick={() => {
              setSelectionMode(!selectionMode)
              setSelectedIds([])
              setBatchMsg(null)
            }}
            className="gap-1.5"
          >
            <CheckSquare className="size-4" />
            {selectionMode ? '退出多选' : '批量打标签'}
          </Button>
          <Button
            size="sm"
            variant={sortBy === 'DateCreated' ? 'default' : 'outline'}
            onClick={() => setSortBy('DateCreated')}
          >
            最新添加
          </Button>
          <Button
            size="sm"
            variant={sortBy === 'CommunityRating' ? 'default' : 'outline'}
            onClick={() => setSortBy('CommunityRating')}
          >
            评分最高
          </Button>
          <Button
            size="sm"
            variant={sortBy === 'SortName' ? 'default' : 'outline'}
            onClick={() => setSortBy('SortName')}
          >
            按名称
          </Button>
        </div>
      </div>

      {batchMsg ? (
        <div className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-sm text-foreground">
          {batchMsg}
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[2/3] rounded-xl" />
          ))}
        </div>
      ) : items.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((item) => (
            <MediaCard
              key={item.Id}
              item={item}
              selectionMode={selectionMode}
              selected={Boolean(item.Id && selectedIds.includes(item.Id))}
              onToggleSelect={toggleSelect}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
          该媒体库暂无内容。
        </div>
      )}

      {/* Floating Batch Tag Bar */}
      {selectionMode && selectedIds.length > 0 ? (
        <div className="fixed right-6 bottom-6 left-6 z-40 mx-auto flex max-w-4xl flex-wrap items-center gap-3 rounded-2xl border border-border bg-card/95 p-4 shadow-2xl backdrop-blur-xl lg:left-64">
          <span className="text-sm font-semibold">
            已选 {selectedIds.length} 项
          </span>
          <Input
            value={batchActors}
            onChange={(e) => setBatchActors(e.target.value)}
            placeholder="批量添加女优（逗号分隔）..."
            className="h-9 flex-1 min-w-44"
          />
          <Input
            value={batchGenres}
            onChange={(e) => setBatchGenres(e.target.value)}
            placeholder="批量添加标签（逗号分隔）..."
            className="h-9 flex-1 min-w-44"
          />
          <Button
            size="sm"
            disabled={batchSaving}
            onClick={() => void handleBatchSave()}
            className="gap-1.5"
          >
            {batchSaving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Tag className="size-4" />
            )}
            批量写入
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setSelectedIds([])}
            title="清空选择"
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : null}
    </div>
  )
}
