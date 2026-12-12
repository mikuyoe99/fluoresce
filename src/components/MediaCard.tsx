import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Check, ListPlus, Play, Star } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePreferences } from '@/contexts/PreferencesContext'
import {
  extractItemCode,
  formatRuntimeTicks,
  getImageUrl,
  getPlaybackProgressPercent,
} from '@/lib/jellyfin'
import { Badge } from '@/components/ui/badge'

interface MediaCardProps {
  item: BaseItemDto
  variant?: 'poster' | 'landscape'
  selectionMode?: boolean
  selected?: boolean
  onToggleSelect?: (item: BaseItemDto) => void
}

export function MediaCard({
  item,
  variant = 'poster',
  selectionMode = false,
  selected = false,
  onToggleSelect,
}: MediaCardProps) {
  const { session } = useAuth()
  const { privacyBlur, addToQueue } = usePreferences()
  const [imgError, setImgError] = useState(false)
  const [queuedToast, setQueuedToast] = useState(false)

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

  const imageTag = isLandscape
    ? item.ImageTags?.Thumb || item.BackdropImageTags?.[0]
    : item.ImageTags?.Primary

  const imgUrl = getImageUrl(session.serverUrl, imageId, imageType, {
    maxWidth: isLandscape ? 640 : 400,
    tag: imageTag || undefined,
  })

  useEffect(() => {
    setImgError(false)
  }, [imgUrl])

  const progress = getPlaybackProgressPercent(item)
  const runtime = formatRuntimeTicks(item.RunTimeTicks)
  const code = extractItemCode(item)
  const subtitle =
    item.Type === 'Episode'
      ? `${item.SeriesName || ''} · S${item.ParentIndexNumber ?? '?'}E${item.IndexNumber ?? '?'}`
      : [code, item.ProductionYear, runtime].filter(Boolean).join(' · ')

  const targetHref =
    item.Type === 'Episode' ? `/play/${item.Id}` : `/item/${item.Id}`

  const cardInner = (
    <>
      <div
        className={`relative overflow-hidden rounded-xl border bg-card shadow-sm transition-all duration-300 ${
          selected
            ? 'border-primary ring-2 ring-primary'
            : 'border-border/60 group-hover:border-primary/60 group-hover:shadow-lg group-hover:shadow-primary/10'
        } ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'}`}
      >
        {imgUrl && !imgError ? (
          <img
            src={imgUrl}
            alt={item.Name || 'Media'}
            loading="lazy"
            onError={() => setImgError(true)}
            className={`h-full w-full object-cover transition-all duration-500 ${
              privacyBlur
                ? 'blur-xl scale-110'
                : 'group-hover:scale-105'
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-muted/50 p-3 text-center text-xs text-muted-foreground">
            {item.Name}
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        {selectionMode ? (
          <div
            className={`absolute top-2 left-2 flex size-6 items-center justify-center rounded-md border transition-colors ${
              selected
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-white/50 bg-black/50 text-transparent'
            }`}
          >
            <Check className="size-4" />
          </div>
        ) : (
          <>
            <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-all duration-300 group-hover:opacity-100">
              <div className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform duration-300 group-hover:scale-110">
                <Play className="ml-0.5 size-5 fill-current" />
              </div>
            </div>

            {item.Type !== 'Series' ? (
              <button
                type="button"
                title="加入稍后观看"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  addToQueue({
                    id: item.Id!,
                    name: item.Name || '未命名',
                    subtitle,
                  })
                  setQueuedToast(true)
                  window.setTimeout(() => setQueuedToast(false), 1200)
                }}
                className="absolute top-2 left-2 flex size-7 items-center justify-center rounded-md bg-black/65 text-white opacity-0 backdrop-blur-md transition-opacity hover:bg-primary group-hover:opacity-100 cursor-pointer"
              >
                {queuedToast ? (
                  <Check className="size-3.5 text-emerald-300" />
                ) : (
                  <ListPlus className="size-3.5" />
                )}
              </button>
            ) : null}
          </>
        )}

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
    </>
  )

  if (selectionMode) {
    return (
      <button
        type="button"
        onClick={() => onToggleSelect?.(item)}
        className="group relative flex flex-col gap-2 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      >
        {cardInner}
      </button>
    )
  }

  return (
    <Link
      to={targetHref}
      className="group relative flex flex-col gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {cardInner}
    </Link>
  )
}
