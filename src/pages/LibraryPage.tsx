import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { ItemSortBy, SortOrder } from '@jellyfin/sdk/lib/generated-client/models'
import { useAuth } from '@/contexts/AuthContext'
import { MediaCard } from '@/components/MediaCard'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

type SortOption = 'DateCreated' | 'SortName' | 'CommunityRating'

export function LibraryPage() {
  const { id } = useParams<{ id: string }>()
  const { api, session } = useAuth()
  const [sortBy, setSortBy] = useState<SortOption>('DateCreated')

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
        includeItemTypes: ['Movie', 'Series'],
        sortBy: sortEnum,
        sortOrder:
          sortBy === 'SortName'
            ? [SortOrder.Ascending]
            : [SortOrder.Descending],
        limit: 60,
        fields: ['PrimaryImageAspectRatio'],
      })
      return res.data
    },
  })

  const items = data?.Items || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">媒体库浏览</h1>
          <p className="text-sm text-muted-foreground">
            共 {data?.TotalRecordCount ?? items.length} 部作品
          </p>
        </div>

        <div className="flex items-center gap-2">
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

      {isLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[2/3] rounded-xl" />
          ))}
        </div>
      ) : items.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((item) => (
            <MediaCard key={item.Id} item={item} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
          该媒体库暂无内容。
        </div>
      )}
    </div>
  )
}
