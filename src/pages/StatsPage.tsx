import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { BarChart3, Clock, Film, Heart, Sparkles, Tag, UserCheck } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export function StatsPage() {
  const { api, session } = useAuth()

  const { data: items, isLoading } = useQuery({
    queryKey: ['stats-all-items', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        recursive: true,
        includeItemTypes: ['Movie', 'Series', 'Video'],
        fields: ['Genres', 'People'],
        limit: 500,
      })
      return res.data.Items || []
    },
  })

  const stats = useMemo(() => {
    const list = items || []
    const total = list.length
    let played = 0
    let favorites = 0
    let totalTicks = 0
    const genreCounts = new Map<string, number>()
    const actorCounts = new Map<string, number>()
    const yearCounts = new Map<number, number>()

    for (const item of list) {
      if (item.UserData?.Played) played += 1
      if (item.UserData?.IsFavorite) favorites += 1
      if (item.RunTimeTicks) totalTicks += item.RunTimeTicks

      for (const g of item.Genres || []) {
        genreCounts.set(g, (genreCounts.get(g) || 0) + 1)
      }
      for (const p of item.People || []) {
        if (p.Type === 'Actor' && p.Name) {
          actorCounts.set(p.Name, (actorCounts.get(p.Name) || 0) + 1)
        }
      }
      if (item.ProductionYear) {
        yearCounts.set(
          item.ProductionYear,
          (yearCounts.get(item.ProductionYear) || 0) + 1,
        )
      }
    }

    const totalHours = Math.round(totalTicks / 10_000_000 / 3600)
    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
    const topActors = Array.from(actorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
    const topYears = Array.from(yearCounts.entries())
      .sort((a, b) => b[0] - a[0])
      .slice(0, 8)

    return {
      total,
      played,
      favorites,
      totalHours,
      watchedPercent: total > 0 ? Math.round((played / total) * 100) : 0,
      topGenres,
      topActors,
      topYears,
    }
  }, [items])

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-56" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <BarChart3 className="size-6 text-primary" />
          片库数据看板
        </h1>
        <p className="text-sm text-muted-foreground">
          统计你的本地媒体库规模、观看完成率、热门女优/演员与标签分布
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Film className="size-4" />
              片库总藏量
            </CardDescription>
            <CardTitle className="text-3xl">{stats.total}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            部电影 / 剧集 / 视频
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Clock className="size-4" />
              累计总时长
            </CardDescription>
            <CardTitle className="text-3xl">{stats.totalHours}h</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            约 {Math.round(stats.totalHours / 24)} 天不间断播放
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Sparkles className="size-4" />
              已看进度
            </CardDescription>
            <CardTitle className="text-3xl">{stats.watchedPercent}%</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            已看 {stats.played} / {stats.total} 部
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Heart className="size-4" />
              我的收藏
            </CardDescription>
            <CardTitle className="text-3xl">{stats.favorites}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            点击卡片即可快速回看
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Top Actors */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheck className="size-4 text-primary" />
              女优 / 演员作品榜 Top 10
            </CardTitle>
            <CardDescription>点击名字可直接跳转到该演员全部作品</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.topActors.length > 0 ? (
              stats.topActors.map(([name, count]) => {
                const max = stats.topActors[0][1] || 1
                const pct = Math.round((count / max) * 100)
                return (
                  <Link
                    key={name}
                    to={`/browse?person=${encodeURIComponent(name)}`}
                    className="block space-y-1 group"
                  >
                    <div className="flex justify-between text-sm">
                      <span className="font-medium group-hover:text-primary">
                        {name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {count} 部
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </Link>
                )
              })
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">
                暂无演员标签数据，可在详情页或「批量打标签」中补全。
              </p>
            )}
          </CardContent>
        </Card>

        {/* Top Genres */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tag className="size-4 text-primary" />
              热门分类标签 Top 10
            </CardTitle>
            <CardDescription>点击标签即可按分类浏览片库</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.topGenres.length > 0 ? (
              stats.topGenres.map(([name, count]) => {
                const max = stats.topGenres[0][1] || 1
                const pct = Math.round((count / max) * 100)
                return (
                  <Link
                    key={name}
                    to={`/browse?genre=${encodeURIComponent(name)}`}
                    className="block space-y-1 group"
                  >
                    <div className="flex justify-between text-sm">
                      <span className="font-medium group-hover:text-primary">
                        {name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {count} 部
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary/80 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </Link>
                )
              })
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">
                暂无分类标签数据，可使用「智能本地整理」自动识别补全！
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Release Years */}
      {stats.topYears.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">发行年份分布</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {stats.topYears.map(([year, count]) => (
              <Badge key={year} variant="secondary" className="px-3 py-1 text-sm">
                {year} 年 · {count} 部
              </Badge>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
