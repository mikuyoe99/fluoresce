import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api'
import { ArrowLeft, Calendar, Clock, Play, Star } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { formatRuntimeTicks, getImageUrl } from '@/lib/jellyfin'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export function ItemDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { api, session } = useAuth()
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('')

  const { data: item, isLoading } = useQuery({
    queryKey: ['item-detail', id, session?.userId],
    enabled: Boolean(api && session?.userId && id),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        ids: [id!],
        userId: session!.userId,
        fields: ['Overview', 'Genres'],
      })
      return res.data.Items?.[0]
    },
  })

  const isSeries = item?.Type === 'Series'

  const { data: seasons } = useQuery({
    queryKey: ['seasons', id, session?.userId],
    enabled: Boolean(api && session?.userId && id && isSeries),
    queryFn: async () => {
      const res = await getShowApi(api!).getSeasons({
        seriesId: id!,
        userId: session!.userId,
      })
      return res.data.Items || []
    },
  })

  useEffect(() => {
    if (seasons && seasons.length > 0 && !selectedSeasonId) {
      setSelectedSeasonId(seasons[0].Id || '')
    }
  }, [seasons, selectedSeasonId])

  const { data: episodes } = useQuery({
    queryKey: ['episodes', id, selectedSeasonId, session?.userId],
    enabled: Boolean(api && session?.userId && id && isSeries && selectedSeasonId),
    queryFn: async () => {
      const res = await getShowApi(api!).getEpisodes({
        seriesId: id!,
        seasonId: selectedSeasonId,
        userId: session!.userId,
        fields: ['Overview'],
      })
      return res.data.Items || []
    },
  })

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-[360px] w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    )
  }

  if (!item || !session) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        未找到该媒体信息。
      </div>
    )
  }

  const backdropUrl = getImageUrl(session.serverUrl, item.Id, 'Backdrop', {
    maxWidth: 1600,
  })
  const posterUrl = getImageUrl(session.serverUrl, item.Id, 'Primary', {
    maxWidth: 500,
  })

  const firstPlayableId = isSeries ? episodes?.[0]?.Id : item.Id

  return (
    <div className="space-y-8">
      <div>
        <Link to="/">
          <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <ArrowLeft className="size-4" />
            返回
          </Button>
        </Link>
      </div>

      {/* Hero Backdrop + Info */}
      <div className="relative overflow-hidden rounded-2xl border border-border/70 bg-card">
        {backdropUrl ? (
          <img
            src={backdropUrl}
            alt={item.Name || ''}
            className="h-[280px] w-full object-cover opacity-35 lg:h-[380px]"
          />
        ) : (
          <div className="h-[280px] w-full bg-gradient-to-br from-primary/15 to-background lg:h-[380px]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/75 to-transparent" />

        <div className="relative -mt-36 flex flex-col gap-6 p-6 lg:-mt-48 lg:flex-row lg:items-end lg:p-10">
          {posterUrl ? (
            <img
              src={posterUrl}
              alt={item.Name || ''}
              className="hidden w-44 shrink-0 rounded-xl border border-border/80 shadow-2xl md:block"
            />
          ) : null}

          <div className="flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {item.Genres?.slice(0, 4).map((g) => (
                <Badge key={g} variant="secondary">
                  {g}
                </Badge>
              ))}
              {item.CommunityRating ? (
                <Badge className="gap-1 bg-amber-500/20 text-amber-300">
                  <Star className="size-3 fill-amber-300" />
                  {item.CommunityRating.toFixed(1)}
                </Badge>
              ) : null}
            </div>

            <h1 className="text-3xl font-bold tracking-tight lg:text-4xl">
              {item.Name}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
              {item.ProductionYear ? (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="size-4" />
                  {item.ProductionYear}
                </span>
              ) : null}
              {item.RunTimeTicks ? (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-4" />
                  {formatRuntimeTicks(item.RunTimeTicks)}
                </span>
              ) : null}
            </div>

            {item.Overview ? (
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground lg:text-base">
                {item.Overview}
              </p>
            ) : null}

            {firstPlayableId ? (
              <div className="pt-2">
                <Link to={`/play/${firstPlayableId}`}>
                  <Button size="lg" className="gap-2">
                    <Play className="size-4 fill-current" />
                    {isSeries ? '播放第 1 集' : '立即播放'}
                  </Button>
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Seasons & Episodes */}
      {isSeries && seasons && seasons.length > 0 ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {seasons.map((season) => (
              <Button
                key={season.Id}
                size="sm"
                variant={selectedSeasonId === season.Id ? 'default' : 'outline'}
                onClick={() => setSelectedSeasonId(season.Id || '')}
              >
                {season.Name}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {episodes?.map((ep) => {
              const epImg = getImageUrl(session.serverUrl, ep.Id, 'Primary', {
                maxWidth: 400,
              })
              return (
                <Link
                  key={ep.Id}
                  to={`/play/${ep.Id}`}
                  className="group flex gap-4 rounded-xl border border-border/70 bg-card/70 p-3 transition-colors hover:border-primary/60 hover:bg-card"
                >
                  <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {epImg ? (
                      <img
                        src={epImg}
                        alt={ep.Name || ''}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                      <Play className="size-6 fill-white text-white" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate font-medium text-foreground group-hover:text-primary">
                      {ep.IndexNumber ? `${ep.IndexNumber}. ` : ''}
                      {ep.Name}
                    </p>
                    {ep.RunTimeTicks ? (
                      <p className="text-xs text-muted-foreground">
                        {formatRuntimeTicks(ep.RunTimeTicks)}
                      </p>
                    ) : null}
                    {ep.Overview ? (
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {ep.Overview}
                      </p>
                    ) : null}
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      ) : null}
    </div>
  )
}
