import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderSearch,
  Globe,
  Loader2,
  Magnet,
  Play,
  Save,
  Search,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePreferences } from '@/contexts/PreferencesContext'
import { normalizeVideoCode } from '@/lib/video-code'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'

interface ScrapedMetadata {
  code: string
  title: string
  overview: string
  coverUrl: string
  releaseDate: string
  actors: string[]
  genres: string[]
}

interface TorrentItem {
  name: string
  size: string
  date: string
  magnet: string
}

type BatchItemStatus = 'idle' | 'scraping' | 'saved' | 'blocked' | 'error'

interface BatchStatusEntry {
  status: BatchItemStatus
  message?: string
  openUrl?: string
  scrapedTitle?: string
}

function extractSearchCode(item: BaseItemDto): string {
  const fileName = item.Path ? item.Path.split(/[\\/]/).pop() || '' : ''
  const cleanFileName = fileName.replace(/\.[^/.]+$/, '')
  const candidates = [item.Name || '', cleanFileName]

  for (const text of candidates) {
    const code = normalizeVideoCode(text)
    if (code) return code
  }

  return (item.Name || cleanFileName || '').trim()
}

const STUDIO_PREFIX_MAP: Array<[RegExp, string]> = [
  [/^(SSIS|SONE|SSNI|SNIS)-/i, 'S1'],
  [/^(IPZZ|IPX|IPZ)-/i, 'IdeaPocket'],
  [/^(MIDV|MIDE|MIAA|MIAE|MIRD|MIMK)-/i, 'Moodyz'],
  [/^(STARS|SDAB|SDNM|SDDE)-/i, 'SOD'],
  [/^(ABP|ABW|ABF)-/i, 'Prestige'],
  [/^(FSDSS|FNS)-/i, 'FALENO'],
  [/^(CAWD|KAWD)-/i, 'kawaii*'],
  [/^(PRED|PGD)-/i, 'Premium'],
  [/^(JUL|JUQ|JUY)-/i, 'Madonna'],
  [/^FC2-PPV-/i, 'FC2'],
]

function detectStudioFromCode(code: string): string | null {
  for (const [pattern, studio] of STUDIO_PREFIX_MAP) {
    if (pattern.test(code)) return studio
  }
  return null
}

function detectLocalTagsFromFilename(item: BaseItemDto): string[] {
  const text = `${item.Name || ''} ${item.Path || ''}`
  const tags: string[] = []
  const code = extractSearchCode(item)
  const studio = detectStudioFromCode(code)
  if (studio) tags.push(studio)
  if (/4k|2160p/i.test(text)) tags.push('4K')
  else if (/1080p/i.test(text)) tags.push('1080P')
  if (/60fps/i.test(text)) tags.push('60FPS')
  if (/x265|h265|hevc/i.test(text)) tags.push('HEVC')
  if (/中字|chinesesub|sub|-c\b|_c\b/i.test(text)) tags.push('中字')
  if (/无码|uncensored/i.test(text)) tags.push('无码')
  if (/\bvr\b/i.test(text)) tags.push('VR')
  return tags
}

function parsePastedPageText(
  rawText: string,
  fallbackCode?: string,
): ScrapedMetadata {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const fc2 = rawText.match(/FC2[-_\s]?PPV[-_\s]?(\d{5,8})/i)
  const codeMatch = rawText.match(/\b([A-Za-z]{2,6})-(\d{2,6})\b/)
  const ignorePrefix = new Set(['H264', 'X264', 'H265', 'X265', 'HEVC', 'MPEG'])
  const code = fc2
    ? `FC2-PPV-${fc2[1]}`
    : codeMatch && !ignorePrefix.has(codeMatch[1].toUpperCase())
      ? `${codeMatch[1].toUpperCase()}-${codeMatch[2]}`
      : (fallbackCode || '').toUpperCase()

  const dateMatch =
    rawText.match(
      /(?:发行日期|發行日期|发布日期|Release\s*Date|日期)[：:\s]*((?:19|20)\d{2}[-/年]\d{1,2}[-/月]\d{1,2})/i,
    ) || rawText.match(/\b((?:19|20)\d{2}-\d{2}-\d{2})\b/)
  const releaseDate = dateMatch
    ? dateMatch[1].replace(/[年/月]/g, '-').replace(/日/g, '')
    : ''

  // Extract title: prefer line containing code and some title text
  const noiseWords =
    /^(missav|javdb|javbus|首页|登录|注册|搜索|免费|收藏|分享|下载|播放|线路|全部|分类|女优|演员|标签|类型)$/i
  const titleLine =
    lines.find(
      (l) =>
        code &&
        l.toUpperCase().includes(code) &&
        l.length > code.length + 2 &&
        l.length < 180,
    ) ||
    lines.find((l) => l.length >= 8 && l.length < 150 && !noiseWords.test(l)) ||
    code

  // Extract actors after label
  const actors: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(?:女优|女優|演员|演員|出演|Actress|Actors?)[：:\s]*(.*)$/i)
    if (m) {
      const rest = m[1].trim() || lines[i + 1] || ''
      for (const part of rest.split(/[,，、/|]+|\s{2,}/)) {
        const clean = part.trim()
        if (clean && clean.length <= 20 && !noiseWords.test(clean) && !actors.includes(clean)) {
          actors.push(clean)
        }
      }
      break
    }
  }

  // Extract genres/tags after label
  const genres: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(?:类型|類型|标签|標籤|类别|類別|Genres?|Tags?)[：:\s]*(.*)$/i)
    if (m) {
      const rest = m[1].trim() || lines[i + 1] || ''
      for (const part of rest.split(/[,，、/|]+|\s{2,}/)) {
        const clean = part.trim()
        if (clean && clean.length <= 16 && !noiseWords.test(clean) && !genres.includes(clean)) {
          genres.push(clean)
        }
      }
      break
    }
  }

  const studio = detectStudioFromCode(code)
  if (studio && !genres.includes(studio)) {
    genres.unshift(studio)
  }

  return {
    code,
    title: titleLine || code || '未命名影片',
    overview:
      lines.find((l) => l.length > 35 && l !== titleLine)?.slice(0, 400) || '',
    coverUrl: '',
    releaseDate,
    actors: actors.slice(0, 12),
    genres: genres.slice(0, 12),
  }
}

function downloadNfoFile(meta: ScrapedMetadata) {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const xml = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<movie>
  <title>${esc(meta.title)}</title>
  <originaltitle>${esc(meta.code)}</originaltitle>
  <plot>${esc(meta.overview)}</plot>
  <premiered>${esc(meta.releaseDate)}</premiered>
${meta.genres.map((g) => `  <genre>${esc(g)}</genre>`).join('\n')}
${meta.actors.map((a) => `  <actor><name>${esc(a)}</name></actor>`).join('\n')}
</movie>
`
  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${meta.code || 'movie'}.nfo`
  a.click()
  URL.revokeObjectURL(url)
}

export function ScraperPage() {
  const [params] = useSearchParams()
  const { api, session } = useAuth()
  const queryClient = useQueryClient()
  const { downloaderConfig } = usePreferences()
  const [pushedMagnet, setPushedMagnet] = useState<string | null>(null)

  const initialQuery = params.get('q') || ''
  const initialItemId = params.get('itemId') || ''

  const [mode, setMode] = useState<'library' | 'manual' | 'embed'>(
    initialQuery || initialItemId ? 'manual' : 'library',
  )
  const [embedSite, setEmbedSite] = useState<'missav' | 'torrentkitty'>('missav')
  const [embedQuery, setEmbedQuery] = useState(initialQuery || 'IPZZ-415')

  // Library auto-scrape state
  const [selectedLibraryId, setSelectedLibraryId] = useState<string>('all')
  const [onlyMissingOverview, setOnlyMissingOverview] = useState(true)
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchStatus, setBatchStatus] = useState<Record<string, BatchStatusEntry>>({})

  // Manual / single scrape state
  const [query, setQuery] = useState(initialQuery)
  const [targetItemId, setTargetItemId] = useState(initialItemId)
  const [scraping, setScraping] = useState(false)
  const [scrapeBlockedUrl, setScrapeBlockedUrl] = useState<string | null>(null)
  const [scrapeError, setScrapeError] = useState<string | null>(null)
  const [metadata, setMetadata] = useState<ScrapedMetadata | null>(null)

  const [searchingTorrents, setSearchingTorrents] = useState(false)
  const [torrentBlockedUrl, setTorrentBlockedUrl] = useState<string | null>(null)
  const [torrentError, setTorrentError] = useState<string | null>(null)
  const [torrents, setTorrents] = useState<TorrentItem[]>([])
  const [copiedMagnet, setCopiedMagnet] = useState<string | null>(null)

  const [savingToJellyfin, setSavingToJellyfin] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [pastedHtmlText, setPastedHtmlText] = useState('')

  // 扫描后自动刮削（服务端常驻监听）
  const [autoWatch, setAutoWatch] = useState(false)
  const [autoBusy, setAutoBusy] = useState(false)

  useEffect(() => {
    let alive = true
    fetch('/api/scrape/auto/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (alive && s) setAutoWatch(Boolean(s.enabled))
      })
      .catch(() => null)
    return () => {
      alive = false
    }
  }, [])

  const toggleAutoWatch = async () => {
    if (!session) return
    setAutoBusy(true)
    try {
      const res = await fetch('/api/scrape/auto/watch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          autoWatch
            ? { enabled: false }
            : {
                enabled: true,
                serverUrl: session.serverUrl,
                accessToken: session.accessToken,
              },
        ),
      })
      const data = await res.json()
      if (data.error) {
        setSaveMessage(data.error)
      } else {
        setAutoWatch(Boolean(data.enabled))
        setSaveMessage(
          data.enabled
            ? '已开启：每次扫描媒体库结束后会自动刮削新条目'
            : '已关闭扫描后自动刮削',
        )
      }
    } catch {
      setSaveMessage('切换自动刮削失败（后端服务未启动？）')
    } finally {
      setAutoBusy(false)
    }
  }

  const { data: views } = useQuery({
    queryKey: ['scraper-views', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getUserViewApi(api!).getUserViews({
        userId: session!.userId,
      })
      return res.data.Items || []
    },
  })

  const {
    data: libraryItems,
    isLoading: loadingLibraryItems,
    refetch: refetchLibraryItems,
  } = useQuery({
    queryKey: ['scraper-library-items', selectedLibraryId, session?.userId],
    enabled: Boolean(api && session?.userId && mode === 'library'),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getItems({
        userId: session!.userId,
        parentId: selectedLibraryId === 'all' ? undefined : selectedLibraryId,
        recursive: true,
        includeItemTypes: ['Movie', 'Series', 'Video'],
        fields: ['Overview', 'Path'],
        limit: 100,
      })
      return res.data.Items || []
    },
  })

  const filteredLibraryItems = useMemo(() => {
    const items = libraryItems || []
    if (!onlyMissingOverview) return items
    return items.filter((it) => !it.Overview || it.Overview.trim().length < 5)
  }, [libraryItems, onlyMissingOverview])

  const missAvDirectUrl = query.trim()
    ? /^https?:\/\//i.test(query.trim())
      ? query.trim()
      : `https://missav.ai/search/${encodeURIComponent(query.trim())}`
    : 'https://missav.ai/'

  const torrentKittyDirectUrl = query.trim()
    ? `https://tw.torrentkitty.one/search/${encodeURIComponent(query.trim())}/`
    : 'https://tw.torrentkitty.one/search'

  const scrapeAndSaveSingleItem = async (item: BaseItemDto) => {
    if (!item.Id || !session) return
    const code = extractSearchCode(item)
    setBatchStatus((prev) => ({
      ...prev,
      [item.Id!]: { status: 'scraping', message: `正在刮削 ${code}...` },
    }))

    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: code }),
      })
      const data = await res.json()

      if (data.blocked) {
        setBatchStatus((prev) => ({
          ...prev,
          [item.Id!]: {
            status: 'blocked',
            message: '触发人机验证，请手动打开',
            openUrl: data.openUrl,
          },
        }))
        return
      }

      if (data.error || !data.metadata) {
        setBatchStatus((prev) => ({
          ...prev,
          [item.Id!]: {
            status: 'error',
            message: data.error || '未解析到元数据',
            openUrl: data.openUrl,
          },
        }))
        return
      }

      const saveRes = await fetch('/api/jellyfin/apply-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          userId: session.userId,
          itemId: item.Id,
          metadata: data.metadata,
        }),
      })
      const saveData = await saveRes.json()
      if (!saveRes.ok || saveData.error) {
        setBatchStatus((prev) => ({
          ...prev,
          [item.Id!]: {
            status: 'error',
            message: saveData.error || '写回 Jellyfin 失败',
          },
        }))
        return
      }

      setBatchStatus((prev) => ({
        ...prev,
        [item.Id!]: {
          status: 'saved',
          message: '已写入 Jellyfin',
          scrapedTitle: data.metadata.title,
        },
      }))
      void queryClient.invalidateQueries({ queryKey: ['library-items'] })
      void queryClient.invalidateQueries({ queryKey: ['latest-items'] })
      void queryClient.invalidateQueries({ queryKey: ['browse-items'] })
      void queryClient.invalidateQueries({ queryKey: ['item-detail', item.Id] })
    } catch {
      setBatchStatus((prev) => ({
        ...prev,
        [item.Id!]: { status: 'error', message: '请求失败' },
      }))
    }
  }

  const runBatchScrape = async () => {
    if (filteredLibraryItems.length === 0) return
    setBatchRunning(true)
    for (const item of filteredLibraryItems) {
      await scrapeAndSaveSingleItem(item)
    }
    setBatchRunning(false)
    void refetchLibraryItems()
  }

  const runSmartLocalTagging = async () => {
    if (!session || filteredLibraryItems.length === 0) return
    setBatchRunning(true)
    for (const item of filteredLibraryItems) {
      if (!item.Id) continue
      const detected = detectLocalTagsFromFilename(item)
      const code = extractSearchCode(item)
      setBatchStatus((prev) => ({
        ...prev,
        [item.Id!]: { status: 'scraping', message: '本地智能识别中...' },
      }))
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
              code,
              genres: Array.from(new Set([...(item.Genres || []), ...detected])),
            },
          }),
        })
        setBatchStatus((prev) => ({
          ...prev,
          [item.Id!]: res.ok
            ? {
                status: 'saved',
                message:
                  detected.length > 0
                    ? `已补全：${detected.join(' / ')}`
                    : `已识别番号：${code}`,
              }
            : { status: 'error', message: '写入失败' },
        }))
      } catch {
        setBatchStatus((prev) => ({
          ...prev,
          [item.Id!]: { status: 'error', message: '请求失败' },
        }))
      }
    }
    setBatchRunning(false)
    void refetchLibraryItems()
  }

  const runScrape = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim()
    if (!q) return
    setScraping(true)
    setScrapeBlockedUrl(null)
    setScrapeError(null)
    setSaveMessage(null)

    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      })
      const data = await res.json()
      if (data.blocked) {
        setScrapeBlockedUrl(data.openUrl || missAvDirectUrl)
        setScrapeError(data.message || '站点需要人机验证')
      } else if (data.error) {
        setScrapeError(data.error)
      } else if (data.metadata) {
        setMetadata(data.metadata)
      }
    } catch {
      setScrapeError('无法连接到本地后端服务，请确认已运行 npm run dev。')
    } finally {
      setScraping(false)
    }
  }

  const runTorrentSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim()
    if (!q) return
    setSearchingTorrents(true)
    setTorrentBlockedUrl(null)
    setTorrentError(null)

    try {
      const res = await fetch(`/api/torrents?q=${encodeURIComponent(q)}`)
      const data = await res.json()
      if (data.blocked) {
        setTorrentBlockedUrl(data.openUrl || torrentKittyDirectUrl)
        setTorrentError(data.message || '站点需要人机验证')
        setTorrents([])
      } else if (data.error) {
        setTorrentError(data.error)
        setTorrents([])
      } else {
        setTorrents(data.items || [])
      }
    } catch {
      setTorrentError('无法连接到本地后端服务，请确认已运行 npm run dev。')
    } finally {
      setSearchingTorrents(false)
    }
  }

  const handleSearchAll = (e: React.FormEvent) => {
    e.preventDefault()
    void runScrape()
    void runTorrentSearch()
  }

  const handleApplyToJellyfin = async () => {
    if (!session || !targetItemId.trim() || !metadata) return
    setSavingToJellyfin(true)
    setSaveMessage(null)
    try {
      const res = await fetch('/api/jellyfin/apply-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
          userId: session.userId,
          itemId: targetItemId.trim(),
          metadata,
        }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        setSaveMessage(data.error || '写入失败')
      } else {
        setSaveMessage('已成功将刮削元数据写入 Jellyfin！')
        void queryClient.invalidateQueries({ queryKey: ['library-items'] })
        void queryClient.invalidateQueries({ queryKey: ['latest-items'] })
        void queryClient.invalidateQueries({ queryKey: ['browse-items'] })
        void queryClient.invalidateQueries({
          queryKey: ['item-detail', targetItemId.trim()],
        })
      }
    } catch {
      setSaveMessage('写入 Jellyfin 请求失败')
    } finally {
      setSavingToJellyfin(false)
    }
  }

  /**
   * 一条龙：后端用无头浏览器重新抓取 → 写 NFO/封面 → 写入 Jellyfin → 上传封面。
   * 与 handleApplyToJellyfin 的区别：不依赖前端已抓到的元数据，后端全流程负责。
   */
  const handleScrapeAndApply = async () => {
    if (!session || !targetItemId.trim()) return
    const code = (metadata?.code || query).trim()
    if (!code) {
      setSaveMessage('请先填写番号或搜索一次')
      return
    }
    setSavingToJellyfin(true)
    setSaveMessage('正在用浏览器刮削并入库，首次可能需要在弹出的窗口完成人机验证…')
    try {
      const res = await fetch('/api/scrape/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: code,
          itemId: targetItemId.trim(),
          serverUrl: session.serverUrl,
          accessToken: session.accessToken,
        }),
      })
      const data = await res.json()
      if (data.blocked) {
        setSaveMessage(data.message || '人机验证未通过，请在弹出的浏览器窗口完成验证后重试')
      } else if (!res.ok || data.error) {
        setSaveMessage(data.error || '刮削入库失败')
      } else {
        const parts = ['已刮削并写入 Jellyfin']
        if (data.assets?.nfoPath) parts.push('NFO 已保存')
        if (data.coverUploaded) parts.push('封面已更新')
        setSaveMessage(parts.join('，'))
        if (data.metadata) {
          setMetadata({
            code: data.metadata.code,
            title: data.metadata.title,
            overview: data.metadata.overview,
            coverUrl: data.metadata.coverUrl,
            releaseDate: data.metadata.releaseDate,
            actors: data.metadata.actors,
            genres: data.metadata.genres,
          } as ScrapedMetadata)
        }
        // 封面 tag 变了，让列表/详情重新拉取，避免继续显示缓存图
        void queryClient.invalidateQueries({ queryKey: ['library-items'] })
        void queryClient.invalidateQueries({ queryKey: ['latest-items'] })
        void queryClient.invalidateQueries({ queryKey: ['browse-items'] })
        void queryClient.invalidateQueries({
          queryKey: ['item-detail', targetItemId.trim()],
        })
      }
    } catch {
      setSaveMessage('刮削入库请求失败')
    } finally {
      setSavingToJellyfin(false)
    }
  }

  const handleCopyMagnet = async (magnet: string) => {
    await navigator.clipboard.writeText(magnet)
    setCopiedMagnet(magnet)
    window.setTimeout(() => setCopiedMagnet(null), 2000)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">刮削与资源中心</h1>
          <p className="text-sm text-muted-foreground">
            自动扫描 Jellyfin 媒体库并批量刮削写入，或按需搜索 MissAV 与 TorrentKitty
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a href={missAvDirectUrl} target="_blank" rel="noreferrer">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ExternalLink className="size-3.5" />
              打开 MissAV
            </Button>
          </a>
          <a href={torrentKittyDirectUrl} target="_blank" rel="noreferrer">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ExternalLink className="size-3.5" />
              打开 TorrentKitty
            </Button>
          </a>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-border/70 pb-3">
        <Button
          size="sm"
          variant={mode === 'library' ? 'default' : 'ghost'}
          onClick={() => setMode('library')}
          className="gap-2"
        >
          <FolderSearch className="size-4" />
          扫描媒体库自动刮削
        </Button>
        <Button
          size="sm"
          variant={mode === 'manual' ? 'default' : 'ghost'}
          onClick={() => setMode('manual')}
          className="gap-2"
        >
          <Search className="size-4" />
          手动搜索 / 找磁力
        </Button>
        <Button
          size="sm"
          variant={mode === 'embed' ? 'default' : 'ghost'}
          onClick={() => setMode('embed')}
          className="gap-2"
        >
          <Globe className="size-4" />
          网页内嵌浏览
        </Button>
      </div>

      {mode === 'library' ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">媒体库待刮削队列</CardTitle>
                <CardDescription>
                  自动从文件名/标题识别番号，无需手动输入，一键刮削并写回 Jellyfin
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={onlyMissingOverview ? 'secondary' : 'outline'}
                  onClick={() => setOnlyMissingOverview(!onlyMissingOverview)}
                >
                  {onlyMissingOverview ? '仅看缺简介条目' : '显示全部条目'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={batchRunning || filteredLibraryItems.length === 0}
                  onClick={() => void runSmartLocalTagging()}
                  className="gap-1.5"
                >
                  <Wand2 className="size-4" />
                  智能本地补全标签
                </Button>
                <Button
                  size="sm"
                  disabled={batchRunning || filteredLibraryItems.length === 0}
                  onClick={() => void runBatchScrape()}
                  className="gap-1.5"
                >
                  {batchRunning ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  一键批量刮削 ({filteredLibraryItems.length})
                </Button>
                <Button
                  size="sm"
                  variant={autoWatch ? 'default' : 'outline'}
                  disabled={autoBusy}
                  onClick={() => void toggleAutoWatch()}
                  className="gap-1.5"
                  title="Jellyfin 扫描媒体库结束后，后端自动刮削新条目（无需页面开着）"
                >
                  {autoBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Wand2 className="size-4" />
                  )}
                  {autoWatch ? '扫描后自动刮削：开' : '扫描后自动刮削：关'}
                </Button>
              </div>
            </div>

            {/* Library Selector Pills */}
            <div className="flex flex-wrap gap-2 pt-3">
              <Button
                size="sm"
                variant={selectedLibraryId === 'all' ? 'default' : 'outline'}
                onClick={() => setSelectedLibraryId('all')}
              >
                全部媒体库
              </Button>
              {views?.map((v) => (
                <Button
                  key={v.Id}
                  size="sm"
                  variant={selectedLibraryId === v.Id ? 'default' : 'outline'}
                  onClick={() => setSelectedLibraryId(v.Id || 'all')}
                >
                  {v.Name}
                </Button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="space-y-2.5">
            {loadingLibraryItems ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                正在读取媒体库条目...
              </div>
            ) : filteredLibraryItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                {onlyMissingOverview
                  ? '当前媒体库中没有缺少简介的条目了，你可以切换「显示全部条目」重新刮削。'
                  : '当前媒体库暂无视频条目。'}
              </div>
            ) : (
              filteredLibraryItems.map((item) => {
                const code = extractSearchCode(item)
                const st = item.Id ? batchStatus[item.Id] : undefined
                return (
                  <div
                    key={item.Id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {item.Name}
                        </span>
                        <Badge variant="outline">{code}</Badge>
                        {st?.status === 'saved' ? (
                          <Badge className="gap-1 bg-emerald-500/20 text-emerald-300">
                            <CheckCircle2 className="size-3" />
                            {st.message}
                          </Badge>
                        ) : st?.status === 'scraping' ? (
                          <Badge className="gap-1">
                            <Loader2 className="size-3 animate-spin" />
                            {st.message}
                          </Badge>
                        ) : st?.status === 'blocked' || st?.status === 'error' ? (
                          <Badge variant="secondary" className="text-amber-300">
                            {st.message}
                          </Badge>
                        ) : null}
                      </div>
                      {item.Path ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {item.Path}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      {st?.openUrl ? (
                        <a href={st.openUrl} target="_blank" rel="noreferrer">
                          <Button size="sm" variant="outline">
                            <ExternalLink className="size-3.5" />
                            打开网页
                          </Button>
                        </a>
                      ) : null}
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={batchRunning || st?.status === 'scraping'}
                        onClick={() => void scrapeAndSaveSingleItem(item)}
                      >
                        <Play className="size-3.5" />
                        刮削
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setQuery(code)
                          setEmbedQuery(code)
                          setTargetItemId(item.Id || '')
                          setMode('embed')
                          setEmbedSite('torrentkitty')
                        }}
                      >
                        <Magnet className="size-3.5" />
                        搜磁力
                      </Button>
                    </div>
                  </div>
                )
              })
            )}
          </CardContent>
        </Card>
      ) : mode === 'embed' ? (
        <Card className="overflow-hidden">
          <CardHeader className="space-y-3 border-b border-border/70 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={embedSite === 'missav' ? 'default' : 'outline'}
                  onClick={() => setEmbedSite('missav')}
                >
                  MissAV 找资源
                </Button>
                <Button
                  size="sm"
                  variant={embedSite === 'torrentkitty' ? 'default' : 'outline'}
                  onClick={() => setEmbedSite('torrentkitty')}
                >
                  TorrentKitty 下资源
                </Button>
              </div>

              <div className="flex flex-1 items-center gap-2 max-w-md">
                <Input
                  value={embedQuery}
                  onChange={(e) => setEmbedQuery(e.target.value)}
                  placeholder="输入番号（如 IPZZ-415）..."
                  className="h-8"
                />
                <a
                  href={
                    embedSite === 'missav'
                      ? embedQuery.trim()
                        ? `https://missav.ai/search/${encodeURIComponent(embedQuery.trim())}`
                        : 'https://missav.ai/'
                      : embedQuery.trim()
                        ? `https://tw.torrentkitty.one/search/${encodeURIComponent(embedQuery.trim())}/`
                        : 'https://tw.torrentkitty.one/search'
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button size="sm" variant="secondary" className="gap-1.5 shrink-0">
                    <ExternalLink className="size-3.5" />
                    新窗口打开
                  </Button>
                </a>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              提示：若目标站点启用了 <code className="text-foreground">X-Frame-Options</code> / Cloudflare 限制导致内嵌区域空白或提示拒绝连接，请直接点击右上角「新窗口打开」。
            </p>
          </CardHeader>

          <CardContent className="p-0">
            <iframe
              key={`${embedSite}-${embedQuery.trim()}`}
              title={embedSite === 'missav' ? 'MissAV' : 'TorrentKitty'}
              src={
                embedSite === 'missav'
                  ? embedQuery.trim()
                    ? `https://missav.ai/search/${encodeURIComponent(embedQuery.trim())}`
                    : 'https://missav.ai/'
                  : embedQuery.trim()
                    ? `https://tw.torrentkitty.one/search/${encodeURIComponent(embedQuery.trim())}/`
                    : 'https://tw.torrentkitty.one/search'
              }
              className="h-[72vh] w-full border-0 bg-background"
              referrerPolicy="no-referrer"
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Manual Search Form */}
          <Card>
            <CardContent className="pt-6">
              <form
                onSubmit={handleSearchAll}
                className="flex flex-col gap-3 md:flex-row"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="输入番号、关键词或完整 MissAV 链接..."
                    className="pl-9"
                  />
                </div>
                <Input
                  value={targetItemId}
                  onChange={(e) => setTargetItemId(e.target.value)}
                  placeholder="可选：Jellyfin 条目 ID（用于写回）"
                  className="md:w-72"
                />
                <Button type="submit" disabled={scraping || searchingTorrents}>
                  {scraping || searchingTorrents ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Wand2 className="size-4" />
                  )}
                  一键刮削 + 搜资源
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* MissAV Metadata Panel */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-lg">
                  <span>MissAV 元数据刮削</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={scraping || !query.trim()}
                    onClick={() => void runScrape()}
                  >
                    {scraping ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      '仅刮削'
                    )}
                  </Button>
                </CardTitle>
                <CardDescription>
                  解析标题、封面、演员、标签与简介
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {scrapeError ? (
                  <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <div className="flex items-center gap-2 font-medium">
                      <AlertTriangle className="size-4 shrink-0" />
                      <span>{scrapeError}</span>
                    </div>
                    {scrapeBlockedUrl ? (
                      <a href={scrapeBlockedUrl} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="outline" className="mt-1 gap-1.5">
                          <ExternalLink className="size-3.5" />
                          在浏览器中直接打开 MissAV
                        </Button>
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {/* Paste Webpage Text Auto-Parser */}
                <div className="space-y-2 rounded-xl border border-border/70 bg-background/40 p-3">
                  <p className="text-xs font-medium text-foreground">
                    粘贴网页文本自动解析（防拦截通用方案）
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    在打开的网页按 Ctrl+A 全选复制后粘贴到下方，自动拆解标题、番号、女优、标签与发行日期：
                  </p>
                  <textarea
                    rows={3}
                    value={pastedHtmlText}
                    onChange={(e) => setPastedHtmlText(e.target.value)}
                    placeholder="在此粘贴 Ctrl+A 复制的网页内容..."
                    className="w-full rounded-lg border border-input bg-background/60 p-2 text-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!pastedHtmlText.trim()}
                    onClick={() => {
                      const parsed = parsePastedPageText(pastedHtmlText, query)
                      setMetadata(parsed)
                      setScrapeError(null)
                      setSaveMessage('已从粘贴内容自动提取元数据，请核对后点击「写入 Jellyfin」。')
                    }}
                  >
                    <Wand2 className="size-3.5" />
                    解析粘贴内容
                  </Button>
                </div>

                {metadata ? (
                  <div className="space-y-4">
                    {metadata.coverUrl ? (
                      <img
                        src={metadata.coverUrl}
                        alt={metadata.title}
                        className="max-h-56 w-full rounded-lg border border-border object-cover"
                      />
                    ) : null}

                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted-foreground">
                        标题
                      </label>
                      <Input
                        value={metadata.title}
                        onChange={(e) =>
                          setMetadata({ ...metadata, title: e.target.value })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          番号 / 原名
                        </label>
                        <Input
                          value={metadata.code}
                          onChange={(e) =>
                            setMetadata({ ...metadata, code: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          发行日期
                        </label>
                        <Input
                          value={metadata.releaseDate}
                          onChange={(e) =>
                            setMetadata({
                              ...metadata,
                              releaseDate: e.target.value,
                            })
                          }
                        />
                      </div>
                    </div>

                    {metadata.actors.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {metadata.actors.map((actor) => (
                          <Badge key={actor} variant="default">
                            {actor}
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    {metadata.genres.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {metadata.genres.map((genre) => (
                          <Badge key={genre} variant="secondary">
                            {genre}
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <Button
                        size="sm"
                        disabled={!targetItemId.trim() || savingToJellyfin}
                        onClick={() => void handleApplyToJellyfin()}
                      >
                        {savingToJellyfin ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Save className="size-4" />
                        )}
                        写入 Jellyfin
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!targetItemId.trim() || savingToJellyfin}
                        onClick={() => void handleScrapeAndApply()}
                        title="后端用浏览器重新刮削，写 NFO/封面并更新 Jellyfin"
                      >
                        {savingToJellyfin ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Sparkles className="size-4" />
                        )}
                        一键刮削并入库
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => downloadNfoFile(metadata)}
                      >
                        <Download className="size-4" />
                        导出 .nfo
                      </Button>
                    </div>

                    {saveMessage ? (
                      <p className="text-xs text-primary">{saveMessage}</p>
                    ) : null}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    输入番号或链接后点击「一键刮削」即可预览元数据。
                  </p>
                )}
              </CardContent>
            </Card>

            {/* TorrentKitty Search Panel */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-lg">
                  <span>TorrentKitty 磁力搜索</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={searchingTorrents || !query.trim()}
                    onClick={() => void runTorrentSearch()}
                  >
                    {searchingTorrents ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      '仅搜磁力'
                    )}
                  </Button>
                </CardTitle>
                <CardDescription>
                  检索可用磁力链接并一键复制或唤起下载器
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {torrentError ? (
                  <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <div className="flex items-center gap-2 font-medium">
                      <AlertTriangle className="size-4 shrink-0" />
                      <span>{torrentError}</span>
                    </div>
                    {torrentBlockedUrl ? (
                      <a href={torrentBlockedUrl} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="outline" className="mt-1 gap-1.5">
                          <ExternalLink className="size-3.5" />
                          在 TorrentKitty 打开搜索
                        </Button>
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {torrents.length > 0 ? (
                  <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
                    {torrents.map((t) => (
                      <div
                        key={t.magnet}
                        className="flex flex-col gap-2 rounded-lg border border-border/60 bg-background/40 p-3"
                      >
                        <p className="break-all text-sm font-medium">{t.name}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            {t.size ? <Badge variant="outline">{t.size}</Badge> : null}
                            {t.date ? <span>{t.date}</span> : null}
                          </div>

                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void handleCopyMagnet(t.magnet)}
                            >
                              {copiedMagnet === t.magnet ? (
                                <>
                                  <Check className="size-3.5 text-emerald-400" />
                                  已复制
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3.5" />
                                  复制磁力
                                </>
                              )}
                            </Button>
                            <a href={t.magnet}>
                              <Button size="sm" variant="outline">
                                <Magnet className="size-3.5" />
                                本地打开
                              </Button>
                            </a>
                            <Button
                              size="sm"
                              onClick={async () => {
                                const res = await fetch('/api/bt/add', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    magnet: t.magnet,
                                    downloadPath:
                                      localStorage.getItem(
                                        'fluoresce_bt_save_path',
                                      ) || undefined,
                                    jellyfinUrl: session?.serverUrl,
                                    jellyfinToken: session?.accessToken,
                                  }),
                                })
                                if (res.ok) {
                                  setPushedMagnet(t.magnet)
                                  window.setTimeout(() => setPushedMagnet(null), 2000)
                                }
                              }}
                            >
                              {pushedMagnet === t.magnet ? '已加入内置下载' : '内置下载'}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                const res = await fetch('/api/downloader/add', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    config: downloaderConfig,
                                    magnet: t.magnet,
                                  }),
                                })
                                if (res.ok) {
                                  setPushedMagnet(t.magnet)
                                  window.setTimeout(() => setPushedMagnet(null), 2000)
                                }
                              }}
                            >
                              推外部下载器
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : !torrentError ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    输入关键词后将自动从 TorrentKitty 检索磁力资源。
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
