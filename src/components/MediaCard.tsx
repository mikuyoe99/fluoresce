import { Link } from 'react-router-dom'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Play, Star } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import {
  formatRuntimeTicks,
  getImageUrl,
  getPlaybackProgressPercent,
} from '@/lib/jellyfin'
import { Badge } from '@/components/ui/badge'

interface MediaCardProps {
  item: BaseItemDto
  variant?: 'poster' | 'landscape'
}

export function MediaCard({ item, variant = 'poster' }: MediaCardProps) {
  const { session } = useAuth()
  if (!session || !item.Id) return null

  const isLandscape = variant === 'landscape'
  const imageId =
    isLandscape && item.ParentBackdropItemId
      ? item.ParentBackdropItemId
      : item.Id
  const imageType = isLandscape
    ? item.ImageTags?.Thumb
      ? 'Thumb'
      : 'Backdrop'
    : 'Primary'

  const imgUrl = getImageUrl(session.serverUrl, imageId, imageType, {
    maxWidth: isLandscape ? 640 : 400,
  })

  const progress = getPlaybackProgressPercent(item)
  const runtime = formatRuntimeTicks(item.RunTimeTicks)
  const subtitle =
    item.Type === 'Episode'
      ? `${item.SeriesName || ''} · S${item.ParentIndexNumber ?? '?'}E${item.IndexNumber ?? '?'}`
      : [item.ProductionYear, runtime].filter(Boolean).join(' · ')

  const targetHref =
    item.Type === 'Episode' ? `/play/${item.Id}` : `/item/${item.Id}`

  return (
    <Link
      to={targetHref}
      className="group relative flex flex-col gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div
        className={`relative overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm transition-all duration-300 group-hover:border-primary/60 group-hover:shadow-lg group-hover:shadow-primary/10 ${
          isLandscape ? 'aspect-video' : 'aspect-[2/3]'
        }`}
      >
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={item.Name || 'Media'}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-muted/50 p-3 text-center text-xs text-muted-foreground">
            {item.Name}
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-all duration-300 group-hover:opacity-100">
          <div className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform duration-300 group-hover:scale-110">
            <Play className="ml-0.5 size-5 fill-current" />
          </div>
        </div>

        {item.CommunityRating ? (
          <Badge
            variant="secondary"
            className="absolute top-2 right-2 gap-1 bg-black/65 text-xs text-amber-300 backdrop-blur-md"
          >
            <Star className="size-3 fill-amber-300 text-amber-300" />
            {item.CommunityRating.toFixed(1)}
          </Badge>
        ) : null}

        {progress > 0 ? (
          <div className="absolute right-0 bottom-0 left-0 h-1 bg-white/20">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        ) : null}
      </div>

      <div className="min-w-0 px-0.5">
        <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">
          {item.Name}
        </p>
        {subtitle ? (
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>
    </Link>
  )
}
