import { Jellyfin, type Api } from '@jellyfin/sdk'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'

export const DEFAULT_SERVER_URL =
  import.meta.env.VITE_JELLYFIN_URL || 'http://192.168.1.5:8096'

const DEVICE_ID_KEY = 'fluoresce_device_id'

function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY)
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : `fluoresce-${Date.now()}`
    localStorage.setItem(DEVICE_ID_KEY, id)
  }
  return id
}

export const jellyfin = new Jellyfin({
  clientInfo: {
    name: 'Fluoresce',
    version: '0.1.0',
  },
  deviceInfo: {
    name: 'Fluoresce Web',
    id: getDeviceId(),
  },
})

export function normalizeServerUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

/**
 * In Vite dev mode, requests to the configured local Jellyfin server are
 * routed through `/jf` proxy to avoid browser CORS restrictions.
 */
export function resolveApiBaseUrl(serverUrl: string): string {
  const normalized = normalizeServerUrl(serverUrl)
  if (
    import.meta.env.DEV &&
    normalized === normalizeServerUrl(DEFAULT_SERVER_URL)
  ) {
    return `${window.location.origin}/jf`
  }
  return normalized
}

export function createJellyfinApi(serverUrl: string, accessToken?: string): Api {
  return jellyfin.createApi(resolveApiBaseUrl(serverUrl), accessToken)
}

export function getImageUrl(
  serverUrl: string,
  itemId: string | undefined,
  type: 'Primary' | 'Backdrop' | 'Thumb' | 'Banner' = 'Primary',
  options?: { maxWidth?: number; maxHeight?: number; tag?: string },
): string | null {
  if (!itemId) return null
  const base = resolveApiBaseUrl(serverUrl)
  const params = new URLSearchParams()
  if (options?.maxWidth) params.set('maxWidth', String(options.maxWidth))
  if (options?.maxHeight) params.set('maxHeight', String(options.maxHeight))
  if (options?.tag) params.set('tag', options.tag)
  params.set('quality', '90')
  const qs = params.toString()
  return `${base}/Items/${itemId}/Images/${type}${qs ? `?${qs}` : ''}`
}

export function getDirectStreamUrl(
  serverUrl: string,
  itemId: string,
  accessToken: string,
): string {
  const base = resolveApiBaseUrl(serverUrl)
  const params = new URLSearchParams({
    Static: 'true',
    mediaSourceId: itemId,
    api_key: accessToken,
  })
  return `${base}/Videos/${itemId}/stream?${params.toString()}`
}

export function getHlsStreamUrl(
  serverUrl: string,
  itemId: string,
  accessToken: string,
  mediaSourceId?: string,
): string {
  const base = resolveApiBaseUrl(serverUrl)
  const params = new URLSearchParams({
    MediaSourceId: mediaSourceId || itemId,
    DeviceId: getDeviceId(),
    api_key: accessToken,
    VideoCodec: 'h264',
    AudioCodec: 'aac,mp3',
    TranscodingMaxAudioChannels: '2',
    SegmentContainer: 'ts',
    MinSegments: '1',
    BreakOnNonKeyFrames: 'true',
  })
  return `${base}/Videos/${itemId}/master.m3u8?${params.toString()}`
}

export function formatRuntimeTicks(ticks?: number | null): string {
  if (!ticks) return ''
  const totalMinutes = Math.round(ticks / 10_000_000 / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export function getPlaybackProgressPercent(item: BaseItemDto): number {
  const pos = item.UserData?.PlaybackPositionTicks
  const total = item.RunTimeTicks
  if (!pos || !total) return 0
  return Math.min(100, Math.max(0, Math.round((pos / total) * 100)))
}

export function extractItemCode(item: BaseItemDto): string | null {
  const fileName = item.Path ? item.Path.split(/[\\/]/).pop() || '' : ''
  const sources = [item.OriginalTitle || '', item.Name || '', fileName]
  const ignorePrefix = new Set(['H264', 'X264', 'H265', 'X265', 'HEVC', 'MPEG', 'MP4'])

  for (const text of sources) {
    const fc2 = text.match(/FC2[-_\s]?PPV[-_\s]?(\d{5,8})/i)
    if (fc2) return `FC2-PPV-${fc2[1]}`

    const m = text.match(/(?:^|[^A-Za-z])([A-Za-z]{2,6})[-_]?(\d{2,6})(?:$|[^0-9])/i)
    if (m && !ignorePrefix.has(m[1].toUpperCase())) {
      return `${m[1].toUpperCase()}-${m[2]}`
    }
  }
  return null
}
