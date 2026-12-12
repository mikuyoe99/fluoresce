import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api'
import { ItemFilter } from '@jellyfin/sdk/lib/generated-client/models'
import { ChevronRight, Info, Play } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePreferences } from '@/contexts/PreferencesContext'
import { formatRuntimeTicks, getImageUrl } from '@/lib/jellyfin'
import { MediaCard } from '@/components/MediaCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export function HomePage() {
  const { api, session } = useAuth()
  const { privacyBlur } = usePreferences()

  const { data: resumeItems, isLoading: loadingResume } = useQuery({
    queryKey: ['resume-items', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getResumeItems({
        userId: session!.userId,
        limit: 12,
        fields: ['PrimaryImageAspectRatio', 'Overview', 'OriginalTitle', 'Path'],
        mediaTypes: ['Video'],
      })
      return res.data.Items || []
    },
  })

  const { data: latestItems, isLoading: loadingLatest } = useQuery({
    queryKey: ['latest-items', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getLatestMedia({
        userId: session!.userId,
        limit: 18,
        fields: ['PrimaryImageAspectRatio', 'Overview', 'OriginalTitle', 'Path'],
        includeItemTypes: ['Movie', 'Series'],
      })
      return res.data || []
    },
  })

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

  const { data: favoriteItems } = useQuery({
    queryKey: ['favorite-items', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        recursive: true,
        filters: [ItemFilter.IsFavorite],
        includeItemTypes: ['Movie', 'Series', 'Video'],
        limit: 12,
        fields: ['PrimaryImageAspectRatio', 'OriginalTitle', 'Path'],
      })
      return res.data.Items || []
    },
  })

  const heroItem = latestItems?.[0]
  const heroBackdrop =
    heroItem && session
      ? getImageUrl(session.serverUrl, heroItem.Id, 'Backdrop', {
          maxWidth: 1600,
        })
      : null

  return (
    <div className="space-y-10">
      {/* Hero Spotlight */}
      {loadingLatest ? (
        <Skeleton className="h-[340px] w-full rounded-2xl" />
      ) : heroItem ? (
        <section className="relative overflow-hidden rounded-2xl border border-border/60 bg-card">
          {heroBackdrop ? (
            <img
              src={heroBackdrop}
              alt={heroItem.Name || 'Featured'}
              className={`h-[340px] w-full object-cover opacity-55 lg:h-[400px] ${
                privacyBlur ? 'blur-2xl scale-105' : ''
              }`}
            />
          ) : (
            <div className="h-[340px] w-full bg-gradient-to-br from-primary/20 to-background lg:h-[400px]" />
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-background via-background/50 to-transparent" />

          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-6 lg:max-w-2xl lg:p-10">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>精选推荐</Badge>
              {heroItem.ProductionYear ? (
                <Badge variant="secondary">{heroItem.ProductionYear}</Badge>
              ) : null}
              {heroItem.RunTimeTicks ? (
                <Badge variant="outline">
                  {formatRuntimeTicks(heroItem.RunTimeTicks)}
                </Badge>
              ) : null}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-foreground lg:text-4xl">
              {heroItem.Name}
            </h1>

            {heroItem.Overview ? (
              <p className="line-clamp-2 text-sm text-muted-foreground lg:text-base">
                {heroItem.Overview}
              </p>
            ) : null}

            <div className="mt-1 flex items-center gap-3">
              <Link
                to={
                  heroItem.Type === 'Series'
                    ? `/item/${heroItem.Id}`
                    : `/play/${heroItem.Id}`
                }
              >
                <Button size="lg">
                  <Play className="size-4 fill-current" />
                  {heroItem.Type === 'Series' ? '查看剧集' : '立即播放'}
                </Button>
              </Link>
              <Link to={`/item/${heroItem.Id}`}>
                <Button variant="outline" size="lg">
                  <Info className="size-4" />
                  详情
                </Button>
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Continue Watching */}
      {loadingResume ? (
        <section className="space-y-4">
          <Skeleton className="h-6 w-32" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="aspect-video rounded-xl" />
            ))}
          </div>
        </section>
      ) : resumeItems && resumeItems.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">继续观看</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
            {resumeItems.map((item) => (
              <MediaCard key={item.Id} item={item} variant="landscape" />
            ))}
          </div>
        </section>
      ) : null}

      {/* My Favorites */}
      {favoriteItems && favoriteItems.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">我的收藏</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {favoriteItems.map((item) => (
              <MediaCard key={item.Id} item={item} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Latest Media */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">最近添加</h2>
          {views?.[0]?.Id ? (
            <Link
              to={`/library/${views[0].Id}`}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
            >
              浏览全部
              <ChevronRight className="size-4" />
            </Link>
          ) : null}
        </div>

        {loadingLatest ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[2/3] rounded-xl" />
            ))}
          </div>
        ) : latestItems && latestItems.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {latestItems.map((item) => (
              <MediaCard key={item.Id} item={item} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            暂无媒体内容，请确认你的 Jellyfin 媒体库已完成扫描。
          </div>
        )}
      </section>
    </div>
  )
}
