import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api'
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api'
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  Clock,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Play,
  Plus,
  Save,
  Star,
  Tag,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePreferences } from '@/contexts/PreferencesContext'
import {
  extractItemCode,
  formatRuntimeTicks,
  getImageUrl,
  resolveApiBaseUrl,
} from '@/lib/jellyfin'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'

export function ItemDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { api, session } = useAuth()
  const { privacyBlur, addToQueue } = usePreferences()
  const queryClient = useQueryClient()
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('')
  const [editingTags, setEditingTags] = useState(false)
  const [draftActors, setDraftActors] = useState<string[]>([])
  const [draftGenres, setDraftGenres] = useState<string[]>([])
  const [newActor, setNewActor] = useState('')
  const [newGenre, setNewGenre] = useState('')
  const [savingTags, setSavingTags] = useState(false)
  const [extractingCover, setExtractingCover] = useState(false)
  const [coverMsg, setCoverMsg] = useState<string | null>(null)
  const [backdropFailed, setBackdropFailed] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)

  const handleExtractCover = async () => {
    if (!session || !item?.Id) return
    setExtractingCover(true)
    setCoverMsg(null)
    try {
      const res = await fetch('/api/jellyfin/extract-cover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          itemId: item.Id,
        }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        setCoverMsg(data.error || '截帧失败')
      } else {
        setCoverMsg('已截取视频画面并设为封面！')
        setPosterFailed(false)
        setBackdropFailed(false)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['item-detail', id] }),
          queryClient.invalidateQueries({ queryKey: ['library-items'] }),
          queryClient.invalidateQueries({ queryKey: ['latest-items'] }),
        ])
      }
    } finally {
      setExtractingCover(false)
    }
  }

  const toggleFavorite = async () => {
    if (!api || !session?.userId || !item?.Id) return
    const ud = getUserDataApi(api)
    if (item.UserData?.IsFavorite) {
      await ud.unmarkFavoriteItem({ itemId: item.Id, userId: session.userId })
    } else {
      await ud.markFavoriteItem({ itemId: item.Id, userId: session.userId })
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['item-detail', id] }),
      queryClient.invalidateQueries({ queryKey: ['favorite-items'] }),
    ])
  }

  const togglePlayed = async () => {
    if (!api || !session?.userId || !item?.Id) return
    const ud = getUserDataApi(api)
    if (item.UserData?.Played) {
      await ud.markUnplayedItem({ itemId: item.Id, userId: session.userId })
    } else {
      await ud.markPlayedItem({ itemId: item.Id, userId: session.userId })
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['item-detail', id] }),
      queryClient.invalidateQueries({ queryKey: ['resume-items'] }),
    ])
  }

  const { data: item, isLoading } = useQuery({
    queryKey: ['item-detail', id, session?.userId],
    enabled: Boolean(api && session?.userId && id),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        ids: [id!],
        userId: session!.userId,
        fields: ['Overview', 'Genres', 'People', 'OriginalTitle', 'Path'],
      })
      return res.data.Items?.[0]
    },
  })

  useEffect(() => {
    setBackdropFailed(false)
    setPosterFailed(false)
    if (item) {
      setDraftActors(
        (item.People || [])
          .filter((p) => p.Type === 'Actor' && p.Name)
          .map((p) => p.Name!),
      )
      setDraftGenres(item.Genres || [])
    }
  }, [item])

  const handleSaveTags = async () => {
    if (!session || !item?.Id) return
    setSavingTags(true)
    try {
      const res = await fetch('/api/jellyfin/apply-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          userId: session.userId,
          itemId: item.Id,
          metadata: {
            actors: draftActors,
            genres: draftGenres,
          },
        }),
      })
      if (res.ok) {
        setEditingTags(false)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['item-detail', id] }),
          queryClient.invalidateQueries({ queryKey: ['sidebar-genres'] }),
          queryClient.invalidateQueries({ queryKey: ['sidebar-actors'] }),
          queryClient.invalidateQueries({ queryKey: ['browse-genres'] }),
          queryClient.invalidateQueries({ queryKey: ['browse-actors'] }),
        ])
      }
    } finally {
      setSavingTags(false)
    }
  }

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

  const hasBackdrop = Boolean(
    (item.BackdropImageTags && item.BackdropImageTags.length > 0) ||
      (item.ParentBackdropImageTags && item.ParentBackdropImageTags.length > 0),
  )
  const backdropTargetId =
    item.BackdropImageTags && item.BackdropImageTags.length > 0
      ? item.Id
      : item.ParentBackdropItemId || item.Id
  const hasPrimary = Boolean(item.ImageTags?.Primary)

  const backdropUrl = hasBackdrop
    ? getImageUrl(session.serverUrl, backdropTargetId, 'Backdrop', {
        maxWidth: 1600,
        tag:
          (item.BackdropImageTags?.[0] || item.ParentBackdropImageTags?.[0]) ??
          undefined,
      })
    : hasPrimary
      ? getImageUrl(session.serverUrl, item.Id, 'Primary', {
          maxWidth: 1200,
          tag: item.ImageTags?.Primary || undefined,
        })
      : null

  const posterUrl = hasPrimary
    ? getImageUrl(session.serverUrl, item.Id, 'Primary', {
        maxWidth: 500,
        tag: item.ImageTags?.Primary || undefined,
      })
    : null

  const firstPlayableId = isSeries ? episodes?.[0]?.Id : item.Id

  const itemCode = extractItemCode(item)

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
        {backdropUrl && !backdropFailed ? (
          <img
            src={backdropUrl}
            alt={item.Name || ''}
            onError={() => setBackdropFailed(true)}
            className={`h-[280px] w-full object-cover opacity-35 lg:h-[380px] ${
              !hasBackdrop || privacyBlur ? 'blur-xl scale-110' : ''
            }`}
          />
        ) : (
          <div className="h-[280px] w-full bg-gradient-to-br from-primary/20 via-card to-background lg:h-[380px]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/75 to-transparent" />

        <div className="relative -mt-36 flex flex-col gap-6 p-6 lg:-mt-48 lg:flex-row lg:items-end lg:p-10">
          {posterUrl && !posterFailed ? (
            <img
              src={posterUrl}
              alt={item.Name || ''}
              onError={() => setPosterFailed(true)}
              className={`hidden w-44 shrink-0 rounded-xl border border-border/80 shadow-2xl md:block ${
                privacyBlur ? 'blur-xl' : ''
              }`}
            />
          ) : (
            <div className="hidden aspect-[2/3] w-44 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-muted/60 p-4 text-center text-xs text-muted-foreground shadow-2xl md:flex">
              {item.Name}
            </div>
          )}

          <div className="flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {itemCode ? (
                <Badge className="font-mono tracking-wide">{itemCode}</Badge>
              ) : null}
              {item.Genres?.slice(0, 6).map((g) => (
                <Link
                  key={g}
                  to={`/browse?genre=${encodeURIComponent(g)}`}
                >
                  <Badge variant="secondary" className="hover:bg-primary/20">
                    {g}
                  </Badge>
                </Link>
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

            {item.People &&
            item.People.some((p) => p.Type === 'Actor' && p.Name) ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground mr-1">
                  <UserCheck className="size-3.5" />
                  女优 / 演员：
                </span>
                {item.People.filter((p) => p.Type === 'Actor' && p.Name).map(
                  (p) => (
                    <Link
                      key={p.Name}
                      to={`/browse?person=${encodeURIComponent(p.Name!)}`}
                    >
                      <Badge className="hover:bg-primary/30">{p.Name}</Badge>
                    </Link>
                  ),
                )}
              </div>
            ) : null}

            {item.Overview ? (
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground lg:text-base">
                {item.Overview}
              </p>
            ) : null}

            {firstPlayableId ? (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link to={`/play/${firstPlayableId}`}>
                  <Button size="lg" className="gap-2">
                    <Play className="size-4 fill-current" />
                    {isSeries ? '播放第 1 集' : '立即播放'}
                  </Button>
                </Link>
                <Link
                  to={`/scraper?itemId=${encodeURIComponent(item.Id || '')}&q=${encodeURIComponent(item.Name || '')}`}
                >
                  <Button variant="outline" size="lg" className="gap-2">
                    <Wand2 className="size-4" />
                    刮削 / 找资源
                  </Button>
                </Link>
                <Button
                  variant="secondary"
                  size="lg"
                  className="gap-2"
                  onClick={() => setEditingTags(!editingTags)}
                >
                  <Tag className="size-4" />
                  编辑标签与女优
                </Button>
                <Button
                  variant={item.UserData?.IsFavorite ? 'default' : 'outline'}
                  size="lg"
                  className="gap-2"
                  onClick={() => void toggleFavorite()}
                >
                  <Heart
                    className={`size-4 ${
                      item.UserData?.IsFavorite ? 'fill-current' : ''
                    }`}
                  />
                  {item.UserData?.IsFavorite ? '已收藏' : '收藏'}
                </Button>
                <Button
                  variant={item.UserData?.Played ? 'secondary' : 'outline'}
                  size="lg"
                  className="gap-2"
                  onClick={() => void togglePlayed()}
                >
                  <Check className="size-4" />
                  {item.UserData?.Played ? '已看过' : '标为已看'}
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="gap-2"
                  onClick={() =>
                    addToQueue({
                      id: firstPlayableId,
                      name: item.Name || '未命名',
                      subtitle: item.ProductionYear ? String(item.ProductionYear) : undefined,
                    })
                  }
                >
                  <ListPlus className="size-4" />
                  加入队列
                </Button>
                {!isSeries ? (
                  <>
                    <Button
                      variant="outline"
                      size="lg"
                      disabled={extractingCover}
                      className="gap-2"
                      onClick={() => void handleExtractCover()}
                    >
                      {extractingCover ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Camera className="size-4" />
                      )}
                      自动截帧设封面
                    </Button>
                    <a
                      href={`${resolveApiBaseUrl(session.serverUrl)}/Items/${firstPlayableId}/Download?api_key=${encodeURIComponent(session.accessToken)}`}
                      download
                    >
                      <Button variant="outline" size="lg" className="gap-2">
                        <Download className="size-4" />
                        下载原片
                      </Button>
                    </a>
                  </>
                ) : null}
              </div>
            ) : null}
            {coverMsg ? (
              <p className="text-xs text-primary">{coverMsg}</p>
            ) : null}
          </div>
        </div>
      </div>

      {/* Inline Tag & Actor Editor */}
      {editingTags ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">快速编辑女优与分类标签</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                女优 / 演员
              </label>
              <div className="flex flex-wrap gap-1.5">
                {draftActors.map((a) => (
                  <Badge key={a} className="gap-1 pr-1">
                    {a}
                    <button
                      type="button"
                      onClick={() =>
                        setDraftActors(draftActors.filter((x) => x !== a))
                      }
                      className="rounded-full p-0.5 hover:bg-black/20 cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={newActor}
                  onChange={(e) => setNewActor(e.target.value)}
                  placeholder="输入女优/演员名称，回车添加..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      const v = newActor.trim()
                      if (v && !draftActors.includes(v)) {
                        setDraftActors([...draftActors, v])
                      }
                      setNewActor('')
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    const v = newActor.trim()
                    if (v && !draftActors.includes(v)) {
                      setDraftActors([...draftActors, v])
                    }
                    setNewActor('')
                  }}
                >
                  <Plus className="size-4" />
                  添加
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                分类标签
              </label>
              <div className="flex flex-wrap gap-1.5">
                {draftGenres.map((g) => (
                  <Badge key={g} variant="secondary" className="gap-1 pr-1">
                    {g}
                    <button
                      type="button"
                      onClick={() =>
                        setDraftGenres(draftGenres.filter((x) => x !== g))
                      }
                      className="rounded-full p-0.5 hover:bg-black/20 cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={newGenre}
                  onChange={(e) => setNewGenre(e.target.value)}
                  placeholder="输入分类标签（如 剧情、4K、中字），回车添加..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      const v = newGenre.trim()
                      if (v && !draftGenres.includes(v)) {
                        setDraftGenres([...draftGenres, v])
                      }
                      setNewGenre('')
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    const v = newGenre.trim()
                    if (v && !draftGenres.includes(v)) {
                      setDraftGenres([...draftGenres, v])
                    }
                    setNewGenre('')
                  }}
                >
                  <Plus className="size-4" />
                  添加
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button
                disabled={savingTags}
                onClick={() => void handleSaveTags()}
              >
                {savingTags ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                保存到 Jellyfin
              </Button>
              <Button variant="ghost" onClick={() => setEditingTags(false)}>
                取消
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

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
