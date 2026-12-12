import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getGenreApi } from '@jellyfin/sdk/lib/utils/api/genre-api'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getPersonApi } from '@jellyfin/sdk/lib/utils/api/person-api'
import { ItemFilter, ItemSortBy, SortOrder } from '@jellyfin/sdk/lib/generated-client/models'
import { Calendar, Sparkles, Tag, UserCheck } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { MediaCard } from '@/components/MediaCard'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export function BrowsePage() {
  const [params] = useSearchParams()
  const { api, session } = useAuth()

  const activeGenre = params.get('genre') || ''
  const activePerson = params.get('person') || ''
  const activeTag = params.get('tag') || ''
  const activeMonth = params.get('month') || ''
  const activeFilter = params.get('filter') || ''
  const libraryId = params.get('libraryId') || undefined

  const { data: genres } = useQuery({
    queryKey: ['browse-genres', session?.userId, libraryId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getGenreApi(api!).getGenres({
        userId: session!.userId,
        parentId: libraryId,
        limit: 50,
      })
      return res.data.Items || []
    },
  })

  const { data: actors } = useQuery({
    queryKey: ['browse-actors', session?.userId, libraryId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getPersonApi(api!).getPersons({
        userId: session!.userId,
        parentId: libraryId,
        personTypes: ['Actor'],
        limit: 50,
      })
      return res.data.Items || []
    },
  })

  const { data: rawItems, isLoading } = useQuery({
    queryKey: [
      'browse-items',
      session?.userId,
      libraryId,
      activeGenre,
      activePerson,
      activeTag,
      activeFilter,
    ],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        parentId: libraryId,
        recursive: true,
        includeItemTypes: ['Movie', 'Series', 'Video'],
        genres: activeGenre ? [activeGenre] : undefined,
        person: activePerson || undefined,
        tags: activeTag ? [activeTag] : undefined,
        filters:
          activeFilter === 'unplayed' ? [ItemFilter.IsUnplayed] : undefined,
        sortBy:
          activeFilter === 'topRated'
            ? [ItemSortBy.CommunityRating]
            : [ItemSortBy.DateCreated],
        sortOrder: [SortOrder.Descending],
        limit: 200,
        fields: ['PrimaryImageAspectRatio'],
      })
      return res.data.Items || []
    },
  })

  const availableMonths = useMemo(() => {
    const counts = new Map<string, number>()
    for (const it of rawItems || []) {
      const d = it.PremiereDate || it.DateCreated
      if (!d) continue
      const ym = d.slice(0, 7)
      if (/^\d{4}-\d{2}$/.test(ym)) {
        counts.set(ym, (counts.get(ym) || 0) + 1)
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[0].localeCompare(a[0]))
  }, [rawItems])

  const items = useMemo(() => {
    const list = rawItems || []
    if (!activeMonth) return list.slice(0, 60)
    return list.filter((it) => {
      const d = it.PremiereDate || it.DateCreated || ''
      return d.startsWith(activeMonth)
    })
  }, [rawItems, activeMonth])

  const pageTitle = activeMonth
    ? `按月筛选：${activeMonth}`
    : activePerson
      ? `女优 / 演员：${activePerson}`
      : activeGenre
        ? `分类标签：${activeGenre}`
        : activeTag
          ? `自定义标签：${activeTag}`
          : activeFilter === 'topRated'
            ? '高分精选'
            : activeFilter === 'unplayed'
              ? '未观看内容'
              : '分类与标签浏览'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{pageTitle}</h1>
        <p className="text-sm text-muted-foreground">
          共 {items?.length ?? 0} 部匹配作品
        </p>
      </div>

      {/* Filter Pills */}
      <div className="space-y-3 rounded-xl border border-border/70 bg-card/50 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Sparkles className="size-3.5" />
            快捷筛选：
          </span>
          <Link to="/browse">
            <Button
              size="sm"
              variant={
                !activeGenre &&
                !activePerson &&
                !activeTag &&
                !activeMonth &&
                !activeFilter
                  ? 'default'
                  : 'outline'
              }
            >
              全部
            </Button>
          </Link>
          <Link to="/browse?filter=topRated">
            <Button
              size="sm"
              variant={activeFilter === 'topRated' ? 'default' : 'outline'}
            >
              高分精选
            </Button>
          </Link>
          <Link to="/browse?filter=unplayed">
            <Button
              size="sm"
              variant={activeFilter === 'unplayed' ? 'default' : 'outline'}
            >
              未观看
            </Button>
          </Link>
        </div>

        {genres && genres.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground mr-1">
              <Tag className="size-3.5" />
              分类标签：
            </span>
            {genres.map((g) => (
              <Link
                key={g.Id || g.Name}
                to={`/browse?genre=${encodeURIComponent(g.Name || '')}`}
              >
                <Button
                  size="sm"
                  variant={activeGenre === g.Name ? 'default' : 'secondary'}
                  className="h-7 px-2.5 text-xs"
                >
                  {g.Name}
                </Button>
              </Link>
            ))}
          </div>
        ) : null}

        {availableMonths.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground mr-1">
              <Calendar className="size-3.5" />
              按月日期：
            </span>
            {availableMonths.slice(0, 16).map(([ym, count]) => (
              <Link
                key={ym}
                to={`/browse?month=${encodeURIComponent(ym)}`}
              >
                <Button
                  size="sm"
                  variant={activeMonth === ym ? 'default' : 'secondary'}
                  className="h-7 px-2.5 text-xs"
                >
                  {ym} ({count})
                </Button>
              </Link>
            ))}
          </div>
        ) : null}

        {actors && actors.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground mr-1">
              <UserCheck className="size-3.5" />
              女优 / 演员：
            </span>
            {actors.map((a) => (
              <Link
                key={a.Id || a.Name}
                to={`/browse?person=${encodeURIComponent(a.Name || '')}`}
              >
                <Button
                  size="sm"
                  variant={activePerson === a.Name ? 'default' : 'secondary'}
                  className="h-7 px-2.5 text-xs"
                >
                  {a.Name}
                </Button>
              </Link>
            ))}
          </div>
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
          该分类下暂无媒体内容。你可以在影片详情页点击「编辑标签与女优」快速补全标签！
        </div>
      )}
    </div>
  )
}
