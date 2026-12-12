import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Hls from 'hls.js'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { ArrowLeft, Loader2, Radio } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { getDirectStreamUrl, getHlsStreamUrl } from '@/lib/jellyfin'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

type StreamMode = 'hls' | 'direct'

export function PlayerPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { api, session } = useAuth()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [mode, setMode] = useState<StreamMode>('direct')
  const [buffering, setBuffering] = useState(true)

  const { data: item } = useQuery({
    queryKey: ['play-item', id, session?.userId],
    enabled: Boolean(api && session?.userId && id),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        ids: [id!],
        userId: session!.userId,
      })
      return res.data.Items?.[0]
    },
  })

  useEffect(() => {
    const video = videoRef.current
    if (!video || !session || !id) return

    let hls: Hls | null = null
    setBuffering(true)

    const streamUrl =
      mode === 'hls'
        ? getHlsStreamUrl(session.serverUrl, id, session.accessToken)
        : getDirectStreamUrl(session.serverUrl, id, session.accessToken)

    if (mode === 'hls' && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
      })
      hls.loadSource(streamUrl)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setBuffering(false)
        void video.play().catch(() => undefined)
      })
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          setBuffering(false)
        }
      })
    } else {
      video.src = streamUrl
      video.onloadedmetadata = () => {
        setBuffering(false)
        if (item?.UserData?.PlaybackPositionTicks) {
          const seconds = item.UserData.PlaybackPositionTicks / 10_000_000
          if (seconds > 5) video.currentTime = seconds
        }
        void video.play().catch(() => undefined)
      }
      video.onerror = () => {
        // Fallback to HLS transcoding if browser cannot direct-play container/codec
        if (mode === 'direct') {
          setMode('hls')
        }
      }
    }

    return () => {
      if (hls) {
        hls.destroy()
      }
    }
  }, [id, mode, session, item?.UserData?.PlaybackPositionTicks])

  // Report playback state to Jellyfin every 10 seconds
  useEffect(() => {
    if (!api || !id) return
    const playstate = getSessionApi(api)

    void playstate
      .reportPlaybackStart({
        playbackStartInfo: { ItemId: id },
      })
      .catch(() => undefined)

    const timer = window.setInterval(() => {
      const video = videoRef.current
      if (!video || video.paused) return
      const ticks = Math.floor(video.currentTime * 10_000_000)
      void playstate
        .reportPlaybackProgress({
          playbackProgressInfo: {
            ItemId: id,
            PositionTicks: ticks,
            IsPaused: video.paused,
          },
        })
        .catch(() => undefined)
    }, 10_000)

    return () => {
      window.clearInterval(timer)
      const video = videoRef.current
      const ticks = video ? Math.floor(video.currentTime * 10_000_000) : 0
      void playstate
        .reportPlaybackStopped({
          playbackStopInfo: {
            ItemId: id,
            PositionTicks: ticks,
          },
        })
        .catch(() => undefined)
    }
  }, [api, id])

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <header className="flex items-center justify-between border-b border-white/10 bg-black/80 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            className="text-white hover:bg-white/10"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft className="size-4" />
            返回
          </Button>
          <h1 className="truncate text-sm font-medium md:text-base">
            {item?.SeriesName
              ? `${item.SeriesName} · ${item.Name}`
              : item?.Name || '正在播放'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="border-white/20 text-white/80">
            <Radio className="mr-1 size-3" />
            {mode === 'direct' ? '直连播放' : 'HLS 转码'}
          </Badge>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setMode(mode === 'direct' ? 'hls' : 'direct')}
          >
            切换为 {mode === 'direct' ? 'HLS 转码' : '直连'}
          </Button>
        </div>
      </header>

      <div className="relative flex flex-1 items-center justify-center">
        {buffering ? (
          <div className="pointer-events-none absolute z-10 flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm text-white/90">
            <Loader2 className="size-4 animate-spin" />
            正在缓冲媒体流...
          </div>
        ) : null}

        <video
          ref={videoRef}
          controls
          playsInline
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          className="max-h-[calc(100vh-64px)] w-full max-w-7xl outline-none"
        />
      </div>
    </div>
  )
}
