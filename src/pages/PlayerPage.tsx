import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Hls from 'hls.js'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api'
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api'
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Captions,
  ExternalLink,
  Gauge,
  Heart,
  Loader2,
  Music,
  PanelLeft,
  PictureInPicture2,
  Radio,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePreferences } from '@/contexts/PreferencesContext'
import { AnimeCompanion } from '@/components/AnimeCompanion'
import {
  extractItemCode,
  getDirectStreamUrl,
  getHlsStreamUrl,
  resolveApiBaseUrl,
} from '@/lib/jellyfin'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

type StreamMode = 'hls' | 'direct'
const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2]

function srtToVttBlobUrl(srtText: string): string {
  const vtt =
    'WEBVTT\n\n' +
    srtText
      .replace(/\r+/g, '')
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
  const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' })
  return URL.createObjectURL(blob)
}

export function PlayerPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const isQueueMode = searchParams.get('queue') === '1'
  const navigate = useNavigate()
  const { api, session } = useAuth()
  const queryClient = useQueryClient()
  const { watchQueue } = usePreferences()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [mode, setMode] = useState<StreamMode>('direct')
  const [buffering, setBuffering] = useState(true)
  const [isPlaying, setIsPlaying] = useState(false)
  const [showCompanion, setShowCompanion] = useState(
    () => localStorage.getItem('fluoresce_show_companion') !== '0',
  )
  const [playbackRate, setPlaybackRate] = useState(1)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [selectedAudioIdx, setSelectedAudioIdx] = useState<number | null>(null)
  const [selectedSubIdx, setSelectedSubIdx] = useState<number | 'local' | 'off' | null>(
    null,
  )
  const [localSubUrl, setLocalSubUrl] = useState<string | null>(null)
  const [localSubData, setLocalSubData] = useState<{
    filename: string
    content: string
  } | null>(null)
  const [savingSubToDir, setSavingSubToDir] = useState(false)
  const [subModalOpen, setSubModalOpen] = useState(false)
  const [deletingItem, setDeletingItem] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [onlyFavFilter, setOnlyFavFilter] = useState(false)
  const [studioFilter, setStudioFilter] = useState('')
  const [monthFilter, setMonthFilter] = useState('')
  const [actorFilter, setActorFilter] = useState('')
  const [timeSortFilter, setTimeSortFilter] = useState<
    'latest' | 'premiere_desc' | 'premiere_asc' | '30d' | '90d' | 'year'
  >('latest')
  const [dirSubInfo, setDirSubInfo] = useState<{
    videoDir: string
    parentDir?: string
    files: Array<{ name: string; filePath: string }>
    parentFiles?: Array<{ name: string; filePath: string }>
  } | null>(null)
  const [subSearch, setSubSearch] = useState('')
  const [loadingDirSubs, setLoadingDirSubs] = useState(false)
  const [resolvedSubBlobUrl, setResolvedSubBlobUrl] = useState<string | null>(null)
  const [dismissSubNotice, setDismissSubNotice] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [currentCueText, setCurrentCueText] = useState('')
  const [bookmarks, setBookmarks] = useState<
    Array<{ time: number; label: string }>
  >(() => {
    try {
      const raw = localStorage.getItem(`fluoresce_bookmarks_${id}`)
      return raw ? (JSON.parse(raw) as Array<{ time: number; label: string }>) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`fluoresce_bookmarks_${id}`)
      setBookmarks(
        raw ? (JSON.parse(raw) as Array<{ time: number; label: string }>) : [],
      )
    } catch {
      setBookmarks([])
    }
  }, [id])

  const addBookmark = () => {
    const video = videoRef.current
    if (!video || !id) return
    const sec = Math.floor(video.currentTime)
    const mins = Math.floor(sec / 60)
    const rem = sec % 60
    const label = `${mins}:${String(rem).padStart(2, '0')}`
    const next = [...bookmarks, { time: sec, label }].sort(
      (a, b) => a.time - b.time,
    )
    setBookmarks(next)
    localStorage.setItem(`fluoresce_bookmarks_${id}`, JSON.stringify(next))
    showToast(`已添加高光书签 ${label}`)
  }

  const removeBookmark = (time: number) => {
    if (!id) return
    const next = bookmarks.filter((b) => b.time !== time)
    setBookmarks(next)
    localStorage.setItem(`fluoresce_bookmarks_${id}`, JSON.stringify(next))
  }

  const handleSnapshot = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const link = document.createElement('a')
    link.download = `${item?.Name || 'snapshot'}-${Math.floor(video.currentTime)}s.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
    showToast('已保存当前帧截图')
  }

  const handlePiP = async () => {
    const video = videoRef.current
    if (!video) return
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture()
    } else if (document.pictureInPictureEnabled) {
      await video.requestPictureInPicture()
    }
  }

  const showToast = (msg: string) => {
    setToastMsg(msg)
    window.setTimeout(() => setToastMsg(null), 1800)
  }

  const { data: item } = useQuery({
    queryKey: ['play-item', id, session?.userId],
    enabled: Boolean(api && session?.userId && id),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        ids: [id!],
        userId: session!.userId,
        fields: ['MediaSources', 'OriginalTitle', 'Path'],
      })
      return res.data.Items?.[0]
    },
  })

  const mediaSource = item?.MediaSources?.[0]
  const audioStreams = useMemo(
    () =>
      (mediaSource?.MediaStreams || []).filter((s) => s.Type === 'Audio'),
    [mediaSource],
  )
  const subtitleStreams = useMemo(
    () =>
      (mediaSource?.MediaStreams || []).filter((s) => s.Type === 'Subtitle'),
    [mediaSource],
  )

  // Auto-select Chinese / default / first subtitle when item loads;
  // if Jellyfin reports 0 subtitle streams, auto-scan the local video directory!
  useEffect(() => {
    if (selectedSubIdx !== null || !item) return
    if (subtitleStreams.length > 0) {
      const preferred =
        subtitleStreams.find((s) =>
          /chi|zho|zh|chs|cht|中文|简体|繁體/i.test(
            `${s.Language || ''} ${s.DisplayTitle || ''}`,
          ),
        ) ||
        subtitleStreams.find((s) => s.IsDefault) ||
        subtitleStreams[0]

      if (preferred?.Index !== undefined) {
        setSelectedSubIdx(preferred.Index)
      }
      return
    }

    if (!session || !id || localSubUrl) return
    let cancelled = false
    void fetch('/api/jellyfin/list-dir-subtitles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serverUrl: session.serverUrl,
        accessToken: session.accessToken,
        userId: session.userId,
        itemId: id,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        async (data: {
          videoDir: string
          files: Array<{ name: string; filePath: string }>
        } | null) => {
          if (cancelled || !data || !data.files || data.files.length === 0) {
            return
          }
          setDirSubInfo(data)
          const preferredFile =
            data.files.find((f) =>
              /zh|chs|cht|中字|cn/i.test(f.name),
            ) || data.files[0]
          const readRes = await fetch('/api/jellyfin/read-subtitle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filePath: preferredFile.filePath }),
          })
          if (!readRes.ok || cancelled) return
          const sub = (await readRes.json()) as {
            filename: string
            content: string
          }
          const url = sub.filename.toLowerCase().endsWith('.vtt')
            ? URL.createObjectURL(
                new Blob([sub.content], { type: 'text/vtt' }),
              )
            : srtToVttBlobUrl(sub.content)
          setLocalSubUrl(url)
          setLocalSubData({ filename: sub.filename, content: sub.content })
          setSelectedSubIdx('local')
          showToast(`已自动挂载目录字幕：${sub.filename}`)
        },
      )
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [item, subtitleStreams, selectedSubIdx, session, id, localSubUrl])

  const { data: seasonEpisodes } = useQuery({
    queryKey: ['play-season-eps', item?.SeriesId, item?.SeasonId, session?.userId],
    enabled: Boolean(
      api &&
        session?.userId &&
        item?.Type === 'Episode' &&
        item?.SeriesId &&
        item?.SeasonId,
    ),
    queryFn: async () => {
      const res = await getShowApi(api!).getEpisodes({
        seriesId: item!.SeriesId!,
        seasonId: item!.SeasonId!,
        userId: session!.userId,
      })
      return res.data.Items || []
    },
  })

  const { data: siblingVideos, isLoading: loadingSiblings } = useQuery({
    queryKey: ['play-siblings', session?.userId],
    enabled: Boolean(api && session?.userId && item?.Type !== 'Episode'),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        recursive: true,
        includeItemTypes: ['Movie', 'Video'],
        limit: 200,
        fields: ['PrimaryImageAspectRatio', 'OriginalTitle', 'Path', 'Genres', 'People'],
      })
      return res.data.Items || []
    },
  })

  const studioPatterns: Record<string, RegExp> = {
    S1: /(SSIS|SONE|SSNI|SNIS)[-_]?\d+/i,
    IdeaPocket: /(IPZZ|IPX|IPZ)[-_]?\d+/i,
    Moodyz: /(MIDV|MIDE|MIAA|MIAE|MIRD|MIMK)[-_]?\d+/i,
    SOD: /(STARS|SDAB|SDNM|SDDE)[-_]?\d+/i,
    Prestige: /(ABP|ABW|ABF)[-_]?\d+/i,
    FALENO: /(FSDSS|FNS)[-_]?\d+/i,
    'kawaii*': /(CAWD|KAWD)[-_]?\d+/i,
    Premium: /(PRED|PGD)[-_]?\d+/i,
    Madonna: /(JUL|JUQ|JUY)[-_]?\d+/i,
    FC2: /FC2[-_\s]?PPV/i,
  }

  const availableMonths = useMemo(() => {
    const set = new Set<string>()
    for (const v of siblingVideos || []) {
      const d = v.PremiereDate || v.DateCreated
      if (d && /^\d{4}-\d{2}/.test(d)) set.add(d.slice(0, 7))
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [siblingVideos])

  const availableActors = useMemo(() => {
    const set = new Set<string>()
    for (const v of siblingVideos || []) {
      for (const p of v.People || []) {
        if (p.Type === 'Actor' && p.Name) set.add(p.Name)
      }
    }
    return Array.from(set).sort()
  }, [siblingVideos])

  const playlistItems = useMemo(() => {
    if (isQueueMode && watchQueue.length > 0) {
      return watchQueue.map((q) => ({ id: q.id, name: q.name, code: null as string | null, isFav: false }))
    }
    if (seasonEpisodes && seasonEpisodes.length > 0) {
      return seasonEpisodes
        .filter((ep) => ep.Id)
        .map((ep) => ({
          id: ep.Id!,
          name: `${ep.IndexNumber ? `${ep.IndexNumber}. ` : ''}${ep.Name || ''}`,
          code: null as string | null,
          isFav: Boolean(ep.UserData?.IsFavorite),
        }))
    }
    const now = Date.now()
    const currentYear = String(new Date().getFullYear())

    const filtered = (siblingVideos || []).filter((v) => {
      if (!v.Id) return false
      if (onlyFavFilter && !v.UserData?.IsFavorite) return false
      if (studioFilter) {
        const inGenres = (v.Genres || []).some(
          (g) => g.toLowerCase() === studioFilter.toLowerCase(),
        )
        const text = `${v.OriginalTitle || ''} ${v.Name || ''} ${v.Path || ''}`
        const pat = studioPatterns[studioFilter]
        if (!inGenres && !(pat && pat.test(text))) return false
      }
      if (monthFilter) {
        const d = v.PremiereDate || v.DateCreated || ''
        if (!d.startsWith(monthFilter)) return false
      }
      if (actorFilter) {
        const hasActor = (v.People || []).some(
          (p) => p.Type === 'Actor' && p.Name === actorFilter,
        )
        if (!hasActor) return false
      }
      if (timeSortFilter === '30d' || timeSortFilter === '90d') {
        const days = timeSortFilter === '30d' ? 30 : 90
        const d = v.PremiereDate || v.DateCreated
        if (!d) return false
        const diffDays = (now - new Date(d).getTime()) / (1000 * 60 * 60 * 24)
        if (diffDays > days) return false
      } else if (timeSortFilter === 'year') {
        const d = v.PremiereDate || v.DateCreated || ''
        if (!d.startsWith(currentYear)) return false
      }
      return true
    })

    if (timeSortFilter === 'premiere_desc') {
      filtered.sort((a, b) =>
        (b.PremiereDate || b.DateCreated || '').localeCompare(
          a.PremiereDate || a.DateCreated || '',
        ),
      )
    } else if (timeSortFilter === 'premiere_asc') {
      filtered.sort((a, b) =>
        (a.PremiereDate || a.DateCreated || '').localeCompare(
          b.PremiereDate || b.DateCreated || '',
        ),
      )
    }

    return filtered.map((v) => ({
      id: v.Id!,
      name: v.Name || '未命名',
      code: extractItemCode(v),
      isFav: Boolean(v.UserData?.IsFavorite),
    }))
  }, [
    isQueueMode,
    watchQueue,
    seasonEpisodes,
    siblingVideos,
    onlyFavFilter,
    studioFilter,
    monthFilter,
    actorFilter,
    timeSortFilter,
  ])

  const toggleCurrentFavorite = async () => {
    if (!api || !session?.userId || !id || !item) return
    const ud = getUserDataApi(api)
    const nextFav = !item.UserData?.IsFavorite
    if (nextFav) {
      await ud.markFavoriteItem({ itemId: id, userId: session.userId })
    } else {
      await ud.unmarkFavoriteItem({ itemId: id, userId: session.userId })
    }
    showToast(nextFav ? '已添加到喜欢 ♥' : '已取消喜欢')
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['play-item', id] }),
      queryClient.invalidateQueries({ queryKey: ['play-siblings'] }),
      queryClient.invalidateQueries({ queryKey: ['favorite-items'] }),
    ])
  }

  const handleDeleteCurrent = async () => {
    if (!session || !id) return
    if (
      !window.confirm(
        `确认永久删除「${item?.Name || id}」的视频文件并从 Jellyfin 移除此媒体吗？此操作不可恢复！`,
      )
    ) {
      return
    }

    setDeletingItem(true)
    try {
      // Release video file stream before deleting on Windows
      const video = videoRef.current
      if (video) {
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
      await new Promise((r) => setTimeout(r, 250))

      const res = await fetch('/api/jellyfin/delete-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          userId: session.userId,
          itemId: id,
        }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        window.alert(data.error || '删除失败')
        return
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['play-siblings'] }),
        queryClient.invalidateQueries({ queryKey: ['library-items'] }),
        queryClient.invalidateQueries({ queryKey: ['latest-items'] }),
        queryClient.invalidateQueries({ queryKey: ['browse-items'] }),
      ])

      const currentIdx = playlistItems.findIndex((p) => p.id === id)
      const nextTarget =
        playlistItems[currentIdx + 1] || playlistItems[currentIdx - 1]
      if (nextTarget && nextTarget.id !== id) {
        navigate(`/play/${nextTarget.id}${isQueueMode ? '?queue=1' : ''}`, {
          replace: true,
        })
      } else {
        navigate('/', { replace: true })
      }
    } finally {
      setDeletingItem(false)
    }
  }

  const nextEpisode = useMemo(() => {
    if (isQueueMode && watchQueue.length > 0 && id) {
      const qIdx = watchQueue.findIndex((q) => q.id === id)
      if (qIdx !== -1 && qIdx + 1 < watchQueue.length) {
        return { Id: watchQueue[qIdx + 1].id, Name: watchQueue[qIdx + 1].name }
      }
    }
    if (!seasonEpisodes || !id) return null
    const idx = seasonEpisodes.findIndex((ep) => ep.Id === id)
    if (idx === -1 || idx + 1 >= seasonEpisodes.length) return null
    return seasonEpisodes[idx + 1]
  }, [seasonEpisodes, id, isQueueMode, watchQueue])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !session || !id) return

    let hls: Hls | null = null
    setBuffering(true)

    const baseHlsUrl = getHlsStreamUrl(
      session.serverUrl,
      id,
      session.accessToken,
      mediaSource?.Id || id,
    )
    const hlsUrl =
      selectedAudioIdx !== null
        ? `${baseHlsUrl}&AudioStreamIndex=${selectedAudioIdx}`
        : baseHlsUrl

    const streamUrl =
      mode === 'hls'
        ? hlsUrl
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
        video.playbackRate = playbackRate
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
        video.playbackRate = playbackRate
        if (item?.UserData?.PlaybackPositionTicks) {
          const seconds = item.UserData.PlaybackPositionTicks / 10_000_000
          if (seconds > 5) {
            video.currentTime = seconds
            const mins = Math.floor(seconds / 60)
            const secs = Math.floor(seconds % 60)
            showToast(`已恢复到 ${mins}:${String(secs).padStart(2, '0')}`)
          }
        }
        void video.play().catch(() => undefined)
      }
      video.onerror = () => {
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
  }, [
    id,
    mode,
    session,
    selectedAudioIdx,
    mediaSource?.Id,
    item?.UserData?.PlaybackPositionTicks,
  ])

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate
    }
  }, [playbackRate])

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const video = videoRef.current
      if (!video) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      switch (e.key) {
        case ' ':
          e.preventDefault()
          if (video.paused) {
            void video.play()
          } else {
            video.pause()
          }
          break
        case 'ArrowLeft':
          e.preventDefault()
          video.currentTime = Math.max(0, video.currentTime - 10)
          showToast('快退 10 秒')
          break
        case 'ArrowRight':
          e.preventDefault()
          video.currentTime = Math.min(video.duration || 0, video.currentTime + 10)
          showToast('快进 10 秒')
          break
        case 'ArrowUp':
          e.preventDefault()
          video.volume = Math.min(1, video.volume + 0.1)
          showToast(`音量 ${Math.round(video.volume * 100)}%`)
          break
        case 'ArrowDown':
          e.preventDefault()
          video.volume = Math.max(0, video.volume - 0.1)
          showToast(`音量 ${Math.round(video.volume * 100)}%`)
          break
        case 'f':
        case 'F':
          e.preventDefault()
          if (document.fullscreenElement) {
            void document.exitFullscreen()
          } else {
            void video.requestFullscreen().catch(() => undefined)
          }
          break
        case 'm':
        case 'M':
          e.preventDefault()
          video.muted = !video.muted
          showToast(video.muted ? '已静音' : '已取消静音')
          break
        case 'b':
        case 'B':
          e.preventDefault()
          addBookmark()
          break
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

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

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate)
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]
    setPlaybackRate(next)
    showToast(`倍速 ${next}x`)
  }

  const handleLocalSubtitle = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const url = file.name.toLowerCase().endsWith('.vtt')
      ? URL.createObjectURL(new Blob([text], { type: 'text/vtt' }))
      : srtToVttBlobUrl(text)
    setLocalSubUrl(url)
    setLocalSubData({ filename: file.name, content: text })
    setSelectedSubIdx('local')
    showToast(`已加载字幕：${file.name}`)
  }

  const openSubtitlePicker = async () => {
    setSubModalOpen(true)
    if (!session || !id) return
    setLoadingDirSubs(true)
    try {
      const res = await fetch('/api/jellyfin/list-dir-subtitles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          userId: session.userId,
          itemId: id,
        }),
      })
      if (res.ok) {
        const data = (await res.json()) as {
          videoDir: string
          files: Array<{ name: string; filePath: string }>
        }
        setDirSubInfo(data)
      }
    } finally {
      setLoadingDirSubs(false)
    }
  }

  const handleLoadDirSubtitle = async (filePath: string) => {
    const res = await fetch('/api/jellyfin/read-subtitle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath }),
    })
    if (!res.ok) return
    const data = (await res.json()) as { filename: string; content: string }
    const url = data.filename.toLowerCase().endsWith('.vtt')
      ? URL.createObjectURL(new Blob([data.content], { type: 'text/vtt' }))
      : srtToVttBlobUrl(data.content)
    setLocalSubUrl(url)
    setLocalSubData({ filename: data.filename, content: data.content })
    setSelectedSubIdx('local')
    setSubModalOpen(false)
    showToast(`已加载视频目录字幕：${data.filename}`)
  }

  const handleSaveSubToVideoDir = async () => {
    if (!session || !id || !localSubData) return
    setSavingSubToDir(true)
    try {
      const res = await fetch('/api/jellyfin/attach-subtitle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          userId: session.userId,
          itemId: id,
          filename: localSubData.filename,
          content: localSubData.content,
        }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        showToast(`已永久保存到视频目录：${data.savedPath}`)
      } else {
        showToast(data.error || '保存字幕失败')
      }
    } finally {
      setSavingSubToDir(false)
    }
  }

  const activeSubtitleUrl = useMemo(() => {
    if (selectedSubIdx === 'off' || selectedSubIdx === null) return null
    if (selectedSubIdx === 'local') return localSubUrl
    if (!session || !id) return null
    const base = resolveApiBaseUrl(session.serverUrl)
    const msId = mediaSource?.Id || id
    return `${base}/Videos/${id}/${msId}/Subtitles/${selectedSubIdx}/0/Stream.vtt?api_key=${encodeURIComponent(session.accessToken)}`
  }, [selectedSubIdx, localSubUrl, session, id, mediaSource?.Id])

  // Fetch remote VTT into same-origin Blob URL so <track> always renders without CORS issues
  useEffect(() => {
    if (!activeSubtitleUrl) {
      setResolvedSubBlobUrl(null)
      return
    }
    if (activeSubtitleUrl.startsWith('blob:')) {
      setResolvedSubBlobUrl(activeSubtitleUrl)
      return
    }

    let cancelled = false
    let createdBlob: string | null = null
    void fetch(activeSubtitleUrl)
      .then((r) => (r.ok ? r.text() : ''))
      .then((vttText) => {
        if (cancelled || !vttText) return
        createdBlob = URL.createObjectURL(
          new Blob([vttText], { type: 'text/vtt;charset=utf-8' }),
        )
        setResolvedSubBlobUrl(createdBlob)
      })
      .catch(() => {
        if (!cancelled) setResolvedSubBlobUrl(null)
      })

    return () => {
      cancelled = true
      if (createdBlob) URL.revokeObjectURL(createdBlob)
    }
  }, [activeSubtitleUrl])

  // Track fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // Keep textTrack 'hidden' (fires cuechange without overlaying video) in windowed mode,
  // and 'showing' in fullscreen mode; also capture activeCues for below-player bar.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const syncTracks = () => {
      for (let i = 0; i < video.textTracks.length; i++) {
        const track = video.textTracks[i]
        if (!resolvedSubBlobUrl) {
          track.mode = 'disabled'
        } else {
          track.mode = isFullscreen ? 'showing' : 'hidden'
        }
      }
    }

    const onCueChange = () => {
      const texts: string[] = []
      for (let i = 0; i < video.textTracks.length; i++) {
        const active = video.textTracks[i].activeCues
        if (active) {
          for (let j = 0; j < active.length; j++) {
            const cue = active[j] as VTTCue
            if (cue.text) texts.push(cue.text.replace(/<[^>]+>/g, ''))
          }
        }
      }
      setCurrentCueText(texts.join('\n'))
    }

    const timer = window.setTimeout(() => {
      syncTracks()
      for (let i = 0; i < video.textTracks.length; i++) {
        video.textTracks[i].addEventListener('cuechange', onCueChange)
      }
    }, 150)

    return () => {
      window.clearTimeout(timer)
      setCurrentCueText('')
      for (let i = 0; i < video.textTracks.length; i++) {
        video.textTracks[i].removeEventListener('cuechange', onCueChange)
      }
    }
  }, [resolvedSubBlobUrl, isFullscreen])

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/80 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-white hover:bg-white/10"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="显示/隐藏左侧选片列表"
          >
            <PanelLeft className="size-4" />
          </Button>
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

        <div className="flex flex-wrap items-center gap-2">
          {audioStreams.length > 1 ? (
            <label className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-xs">
              <Music className="size-3.5 text-white/70" />
              <select
                value={selectedAudioIdx ?? ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : null
                  setSelectedAudioIdx(val)
                  if (val !== null && mode !== 'hls') {
                    setMode('hls')
                  }
                }}
                className="bg-transparent text-white outline-none"
              >
                <option value="" className="bg-zinc-900">
                  默认音轨
                </option>
                {audioStreams.map((a) => (
                  <option
                    key={a.Index}
                    value={a.Index}
                    className="bg-zinc-900"
                  >
                    {a.DisplayTitle || a.Language || `音轨 ${a.Index}`}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-xs">
            <Captions className="size-3.5 text-white/70" />
            <select
              value={
                selectedSubIdx === null || selectedSubIdx === 'off'
                  ? 'off'
                  : String(selectedSubIdx)
              }
              onChange={(e) => {
                const v = e.target.value
                if (v === 'off') setSelectedSubIdx('off')
                else if (v === 'local') setSelectedSubIdx('local')
                else setSelectedSubIdx(Number(v))
              }}
              className="bg-transparent text-white outline-none"
            >
              <option value="off" className="bg-zinc-900">
                关闭字幕
              </option>
              {subtitleStreams.map((s) => (
                <option
                  key={s.Index}
                  value={String(s.Index)}
                  className="bg-zinc-900"
                >
                  {s.DisplayTitle || s.Language || `字幕 ${s.Index}`}
                </option>
              ))}
              {localSubUrl ? (
                <option value="local" className="bg-zinc-900">
                  本地外挂字幕
                </option>
              ) : null}
            </select>
          </label>

          <input
            ref={fileInputRef}
            type="file"
            accept=".srt,.vtt,.ass"
            className="hidden"
            onChange={(e) => void handleLocalSubtitle(e)}
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void openSubtitlePicker()}
            className="gap-1 text-white/90 hover:bg-white/10"
            title="浏览当前视频目录字幕或选择本地文件"
          >
            <Upload className="size-3.5" />
            外挂字幕
          </Button>

          {localSubData ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={savingSubToDir}
              onClick={() => void handleSaveSubToVideoDir()}
              title="自动重命名为与视频同名并保存到视频所在目录"
              className="gap-1 text-xs"
            >
              {savingSubToDir ? (
                <Loader2 className="size-3 animate-spin" />
              ) : null}
              存到视频目录
            </Button>
          ) : null}

          <Button
            size="sm"
            variant="ghost"
            onClick={addBookmark}
            className="gap-1 text-white/90 hover:bg-white/10"
            title="记录当前时间点书签 (快捷键 B)"
          >
            <Bookmark className="size-3.5" />
            打书签
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={handleSnapshot}
            className="gap-1 text-white/90 hover:bg-white/10"
            title="截取当前画面"
          >
            <Camera className="size-3.5" />
            截图
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => void handlePiP()}
            className="gap-1 text-white/90 hover:bg-white/10"
            title="画中画"
          >
            <PictureInPicture2 className="size-3.5" />
          </Button>

          <Button
            size="sm"
            variant={item?.UserData?.IsFavorite ? 'secondary' : 'ghost'}
            onClick={() => void toggleCurrentFavorite()}
            className={`gap-1 ${
              item?.UserData?.IsFavorite
                ? 'text-pink-400'
                : 'text-white/90 hover:bg-white/10'
            }`}
            title="喜欢 / 收藏此视频"
          >
            <Heart
              className={`size-3.5 ${
                item?.UserData?.IsFavorite ? 'fill-pink-400 text-pink-400' : ''
              }`}
            />
            {item?.UserData?.IsFavorite ? '已喜欢' : '喜欢'}
          </Button>

          <Button
            size="sm"
            variant="ghost"
            disabled={deletingItem}
            onClick={() => void handleDeleteCurrent()}
            className="gap-1 text-red-400 hover:bg-red-500/15 hover:text-red-300"
            title="删除视频文件并从 Jellyfin 移除"
          >
            {deletingItem ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            删除
          </Button>

          <Button
            size="sm"
            variant={showCompanion ? 'secondary' : 'ghost'}
            onClick={() => {
              const next = !showCompanion
              setShowCompanion(next)
              localStorage.setItem('fluoresce_show_companion', next ? '1' : '0')
            }}
            className="gap-1 text-white/90 hover:bg-white/10"
            title="显示/隐藏跳舞看板娘"
          >
            <Sparkles className="size-3.5" />
            看板娘
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={cycleSpeed}
            className="gap-1 text-white/90 hover:bg-white/10"
            title="点击切换倍速"
          >
            <Gauge className="size-3.5" />
            {playbackRate}x
          </Button>

          {nextEpisode?.Id ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                navigate(
                  `/play/${nextEpisode.Id}${isQueueMode ? '?queue=1' : ''}`,
                )
              }
              className="gap-1"
            >
              <SkipForward className="size-3.5" />
              下一集
            </Button>
          ) : null}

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

      <div className="flex flex-1 min-h-0">
        {/* Left Video Switcher Sidebar */}
        {sidebarOpen ? (
          <aside className="flex w-64 shrink-0 flex-col border-r border-white/10 bg-zinc-950/90 lg:w-72">
            <div className="space-y-2 border-b border-white/10 px-3 py-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-white/70">
                <span>
                  {isQueueMode
                    ? `稍后观看队列 (${playlistItems.length})`
                    : seasonEpisodes && seasonEpisodes.length > 0
                      ? `剧集选集 (${playlistItems.length})`
                      : `媒体库选片 (${playlistItems.length})`}
                </span>
                {!isQueueMode && !(seasonEpisodes && seasonEpisodes.length > 0) ? (
                  <button
                    type="button"
                    onClick={() => setOnlyFavFilter(!onlyFavFilter)}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] transition-colors cursor-pointer ${
                      onlyFavFilter
                        ? 'bg-pink-500/25 text-pink-300 border border-pink-400/40'
                        : 'bg-white/10 text-white/70 hover:bg-white/15'
                    }`}
                  >
                    <Heart
                      className={`size-2.5 ${onlyFavFilter ? 'fill-pink-300' : ''}`}
                    />
                    仅喜欢
                  </button>
                ) : null}
              </div>

              {!isQueueMode &&
              !(seasonEpisodes && seasonEpisodes.length > 0) ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={studioFilter}
                    onChange={(e) => setStudioFilter(e.target.value)}
                    className="rounded-md border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white/90 outline-none"
                  >
                    <option value="" className="bg-zinc-900">
                      全部厂商
                    </option>
                    {Object.keys(studioPatterns).map((st) => (
                      <option key={st} value={st} className="bg-zinc-900">
                        {st}
                      </option>
                    ))}
                  </select>

                  <select
                    value={monthFilter}
                    onChange={(e) => setMonthFilter(e.target.value)}
                    className="rounded-md border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white/90 outline-none"
                  >
                    <option value="" className="bg-zinc-900">
                      全部月份
                    </option>
                    {availableMonths.map((ym) => (
                      <option key={ym} value={ym} className="bg-zinc-900">
                        {ym}
                      </option>
                    ))}
                  </select>

                  <select
                    value={actorFilter}
                    onChange={(e) => setActorFilter(e.target.value)}
                    className="rounded-md border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white/90 outline-none"
                  >
                    <option value="" className="bg-zinc-900">
                      全部女优
                    </option>
                    {availableActors.map((a) => (
                      <option key={a} value={a} className="bg-zinc-900">
                        {a}
                      </option>
                    ))}
                  </select>

                  <select
                    value={timeSortFilter}
                    onChange={(e) =>
                      setTimeSortFilter(
                        e.target.value as
                          | 'latest'
                          | 'premiere_desc'
                          | 'premiere_asc'
                          | '30d'
                          | '90d'
                          | 'year',
                      )
                    }
                    className="rounded-md border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white/90 outline-none"
                  >
                    <option value="latest" className="bg-zinc-900">
                      最新入库
                    </option>
                    <option value="premiere_desc" className="bg-zinc-900">
                      发行 新→旧
                    </option>
                    <option value="premiere_asc" className="bg-zinc-900">
                      发行 旧→新
                    </option>
                    <option value="30d" className="bg-zinc-900">
                      近 30 天
                    </option>
                    <option value="90d" className="bg-zinc-900">
                      近 90 天
                    </option>
                    <option value="year" className="bg-zinc-900">
                      今年
                    </option>
                  </select>
                </div>
              ) : null}
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-2 max-h-[calc(100vh-140px)]">
              {loadingSiblings ? (
                <div className="flex items-center gap-2 px-3 py-4 text-xs text-white/50">
                  <Loader2 className="size-3.5 animate-spin" />
                  加载片单...
                </div>
              ) : playlistItems.length > 0 ? (
                playlistItems.map((pl) => {
                  const active = pl.id === id
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() =>
                        navigate(
                          `/play/${pl.id}${isQueueMode ? '?queue=1' : ''}`,
                        )
                      }
                      className={`w-full truncate rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary text-primary-foreground font-medium'
                          : 'text-white/75 hover:bg-white/10 hover:text-white'
                      }`}
                      title={pl.name}
                    >
                      {pl.isFav ? (
                        <Heart className="mr-1 inline size-3 fill-pink-400 text-pink-400" />
                      ) : null}
                      {pl.code ? (
                        <span className="mr-1.5 rounded bg-white/15 px-1 py-0.5 font-mono text-[10px]">
                          {pl.code}
                        </span>
                      ) : null}
                      {pl.name}
                    </button>
                  )
                })
              ) : (
                <p className="px-3 py-4 text-xs text-white/40">暂无其他视频</p>
              )}
            </div>
          </aside>
        ) : null}

        <div className="relative flex flex-1 items-center justify-center min-w-0">
        {buffering ? (
          <div className="pointer-events-none absolute z-10 flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm text-white/90">
            <Loader2 className="size-4 animate-spin" />
            正在缓冲媒体流...
          </div>
        ) : null}

        {toastMsg ? (
          <div className="pointer-events-none absolute top-6 z-20 rounded-full bg-black/75 px-4 py-1.5 text-xs font-medium text-white backdrop-blur-md">
            {toastMsg}
          </div>
        ) : null}

        {item &&
        subtitleStreams.length === 0 &&
        !localSubUrl &&
        !dismissSubNotice ? (
          <div className="absolute top-4 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-amber-400/40 bg-black/80 px-4 py-2 text-xs text-white shadow-xl backdrop-blur-md">
            <Captions className="size-4 text-amber-300" />
            <span>当前视频未检测到字幕</span>
            <a
              href={`https://subhd.tv/search/${encodeURIComponent(item.Name || '')}`}
              target="_blank"
              rel="noreferrer"
            >
              <Button size="sm" variant="secondary" className="h-7 gap-1 px-2.5 text-xs">
                <ExternalLink className="size-3" />
                去 SubHD 下载字幕
              </Button>
            </a>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-white/25 px-2.5 text-xs text-white hover:bg-white/10"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3" />
              加载本地字幕
            </Button>
            <button
              type="button"
              onClick={() => setDismissSubNotice(true)}
              className="rounded p-0.5 text-white/60 hover:text-white cursor-pointer"
              title="关闭提示"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}

        <video
          ref={videoRef}
          controls
          playsInline
          onWaiting={() => setBuffering(true)}
          onPlaying={() => {
            setBuffering(false)
            setIsPlaying(true)
            const v = videoRef.current
            if (v && resolvedSubBlobUrl) {
              for (let i = 0; i < v.textTracks.length; i++) {
                v.textTracks[i].mode = isFullscreen ? 'showing' : 'hidden'
              }
            }
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false)
            if (nextEpisode?.Id) {
              navigate(
                `/play/${nextEpisode.Id}${isQueueMode ? '?queue=1' : ''}`,
              )
            }
          }}
          className="max-h-[calc(100vh-140px)] w-full max-w-7xl outline-none"
        >
          {resolvedSubBlobUrl ? (
            <track
              key={resolvedSubBlobUrl}
              kind="subtitles"
              label="字幕"
              src={resolvedSubBlobUrl}
              default
            />
          ) : null}
        </video>
        </div>
      </div>

      {/* Dedicated Subtitle Bar Below Video (Windowed Mode) */}
      {!isFullscreen && resolvedSubBlobUrl ? (
        <div className="flex min-h-12 items-center justify-center border-t border-white/10 bg-zinc-950/95 px-6 py-2 text-center">
          <p className="whitespace-pre-line text-base font-medium leading-snug text-white md:text-lg">
            {currentCueText || (
              <span className="text-xs text-white/35">字幕已开启（等待台词...）</span>
            )}
          </p>
        </div>
      ) : null}

      {bookmarks.length > 0 ? (
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-black/85 px-4 py-2">
          <span className="text-[11px] text-white/50">高光书签：</span>
          {bookmarks.map((b) => (
            <div
              key={`${b.time}-${b.label}`}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime = b.time
                  }
                }}
                className="hover:text-primary cursor-pointer"
              >
                {b.label}
              </button>
              <button
                type="button"
                onClick={() => removeBookmark(b.time)}
                className="text-white/50 hover:text-destructive cursor-pointer"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {showCompanion ? (
        <AnimeCompanion
          isPlaying={isPlaying}
          onClose={() => {
            setShowCompanion(false)
            localStorage.setItem('fluoresce_show_companion', '0')
          }}
        />
      ) : null}

      <footer className="hidden items-center justify-center gap-6 border-t border-white/10 bg-black/90 py-1.5 text-[11px] text-white/50 sm:flex">
        <span>Space 播放/暂停</span>
        <span>← / → 快退/快进 10s</span>
        <span>↑ / ↓ 音量</span>
        <span>B 打书签</span>
        <span>F 全屏</span>
        <span>M 静音</span>
      </footer>

      {/* Video-directory Subtitle Picker Modal */}
      {subModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setSubModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">选择外挂字幕</h3>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="truncate text-xs text-muted-foreground">
                当前视频目录：{dirSubInfo?.videoDir || '正在读取...'}
              </p>

              {loadingDirSubs ? (
                <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  正在扫描视频目录与上级目录中的字幕文件...
                </div>
              ) : (
                <>
                  {dirSubInfo && dirSubInfo.files.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-primary">
                        当前目录 / 匹配番号字幕 ({dirSubInfo.files.length})
                      </p>
                      <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                        {dirSubInfo.files.map((f) => (
                          <button
                            key={f.filePath}
                            type="button"
                            onClick={() => void handleLoadDirSubtitle(f.filePath)}
                            className="flex w-full items-center justify-between rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-left text-xs hover:bg-primary/15 cursor-pointer"
                          >
                            <span className="truncate font-medium">{f.name}</span>
                            <Badge variant="secondary">点击加载</Badge>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {dirSubInfo?.parentFiles && dirSubInfo.parentFiles.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] font-medium text-muted-foreground">
                          上级目录 ({dirSubInfo.parentDir || 'E:\\Games'}) 全部字幕 ({dirSubInfo.parentFiles.length})
                        </p>
                        <input
                          value={subSearch}
                          onChange={(e) => setSubSearch(e.target.value)}
                          placeholder="搜索文件名/番号..."
                          className="h-7 w-40 rounded-md border border-input bg-background/60 px-2 text-xs outline-none focus:ring-1 focus:ring-ring"
                        />
                      </div>
                      <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                        {dirSubInfo.parentFiles
                          .filter(
                            (f) =>
                              !subSearch.trim() ||
                              f.name
                                .toLowerCase()
                                .includes(subSearch.trim().toLowerCase()),
                          )
                          .slice(0, 60)
                          .map((f) => (
                            <button
                              key={f.filePath}
                              type="button"
                              onClick={() => void handleLoadDirSubtitle(f.filePath)}
                              className="flex w-full items-center justify-between rounded-lg border border-border/60 bg-background/50 px-3 py-1.5 text-left text-xs hover:border-primary hover:bg-primary/10 cursor-pointer"
                            >
                              <span className="truncate">{f.name}</span>
                              <Badge variant="outline">加载</Badge>
                            </button>
                          ))}
                      </div>
                    </div>
                  ) : dirSubInfo && dirSubInfo.files.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      当前视频目录及上级目录下暂未发现 .srt / .vtt / .ass 字幕文件
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border/60 pt-3">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setSubModalOpen(false)
                  fileInputRef.current?.click()
                }}
                className="gap-1.5"
              >
                <Upload className="size-3.5" />
                从电脑其他文件夹选择...
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSubModalOpen(false)}
              >
                关闭
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
