import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { useAuth } from '@/contexts/AuthContext'
import { MediaCard } from '@/components/MediaCard'
import { Skeleton } from '@/components/ui/skeleton'

export function SearchPage() {
  const [params] = useSearchParams()
  const query = params.get('q') || ''
  const { api, session } = useAuth()

  const { data: items, isLoading } = useQuery({
    queryKey: ['search', query, session?.userId],
    enabled: Boolean(api && session?.userId && query.trim()),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        searchTerm: query.trim(),
        recursive: true,
        includeItemTypes: ['Movie', 'Series', 'Episode'],
        limit: 40,
      })
      return res.data.Items || []
    },
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          搜索结果：{query || '—'}
        </h1>
        {!isLoading && items ? (
          <p className="text-sm text-muted-foreground">
            找到 {items.length} 条相关内容
          </p>
        ) : null}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[2/3] rounded-xl" />
          ))}
        </div>
      ) : items && items.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((item) => (
            <MediaCard key={item.Id} item={item} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
          没有找到匹配的内容，请尝试其他关键词。
        </div>
      )}
    </div>
  )
}
