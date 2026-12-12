import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ExternalLink, Flame, Globe, Magnet, Plus, Trash2, Wand2 } from 'lucide-react'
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

interface ResourceSite {
  id: string
  name: string
  description: string
  baseUrl: string
  searchTemplate?: string
}

const DEFAULT_SITES: ResourceSite[] = [
  {
    id: 'missav',
    name: 'MissAV',
    description: '查找番号详情、封面、女优与在线预览',
    baseUrl: 'https://missav.ai/',
    searchTemplate: 'https://missav.ai/search/{q}',
  },
  {
    id: 'torrentkitty',
    name: 'TorrentKitty',
    description: '通用影视与番号磁力链接检索',
    baseUrl: 'https://tw.torrentkitty.one/search',
    searchTemplate: 'https://tw.torrentkitty.one/search/{q}/',
  },
  {
    id: 'yts',
    name: 'YTS 电影',
    description: '高清 1080P / 4K 电影种子与磁力下载',
    baseUrl: 'https://yts.mx/',
    searchTemplate: 'https://yts.mx/browse-movies/{q}/all/all/0/latest/0/all',
  },
  {
    id: 'bt4g',
    name: 'BT4G 磁力',
    description: '综合电影、剧集、动漫磁力搜索',
    baseUrl: 'https://bt4g.org/',
    searchTemplate: 'https://bt4g.org/search/{q}',
  },
  {
    id: 'subhd',
    name: 'SubHD 字幕',
    description: '搜索并下载电影外挂中文字幕 (.srt / .ass)',
    baseUrl: 'https://subhd.tv/',
    searchTemplate: 'https://subhd.tv/search/{q}',
  },
  {
    id: 'mikan',
    name: 'Mikan 蜜柑计划',
    description: '新番动漫、字幕组种子与磁力聚合',
    baseUrl: 'https://mikanani.me/',
    searchTemplate: 'https://mikanani.me/Home/Search?searchstr={q}',
  },
  {
    id: 'nyaa',
    name: 'Nyaa 动漫',
    description: '全球动漫生肉/熟肉种子与磁力检索',
    baseUrl: 'https://nyaa.si/',
    searchTemplate: 'https://nyaa.si/?q={q}',
  },
]

const STORAGE_KEY = 'fluoresce_resource_sites'

function loadCustomSites(): ResourceSite[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    return JSON.parse(raw) as ResourceSite[]
  } catch {
    return []
  }
}

function openPopupWindow(url: string) {
  const width = Math.min(1280, Math.max(960, window.screen.availWidth - 160))
  const height = Math.min(860, Math.max(680, window.screen.availHeight - 120))
  const left = Math.round((window.screen.availWidth - width) / 2)
  const top = Math.round((window.screen.availHeight - height) / 2)

  window.open(
    url,
    'fluoresce_resource_window',
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes,location=yes`,
  )
}

export function ResourceCenterPage() {
  const [params, setParams] = useSearchParams()
  const [customSites, setCustomSites] = useState<ResourceSite[]>(loadCustomSites)
  const [searchQuery, setSearchQuery] = useState(params.get('q') || '')
  const [showAddForm, setShowAddForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newUrl, setNewUrl] = useState('')
  const [pasteText, setPasteText] = useState('')

  const extractedCodes = useMemo(() => {
    const matches = pasteText.match(/\b([A-Za-z]{2,6})-(\d{2,6})\b/g) || []
    const ignore = new Set(['H264', 'X264', 'H265', 'X265', 'UTF'])
    const unique = new Set<string>()
    for (const m of matches) {
      const prefix = m.split('-')[0].toUpperCase()
      if (!ignore.has(prefix)) {
        unique.add(m.toUpperCase())
      }
    }
    return Array.from(unique)
  }, [pasteText])

  const allSites = [...DEFAULT_SITES, ...customSites]
  const activeSiteId = params.get('site') || 'missav'
  const activeSite =
    allSites.find((s) => s.id === activeSiteId) || DEFAULT_SITES[0]

  useEffect(() => {
    setSearchQuery(params.get('q') || '')
  }, [params])

  const buildSiteUrl = (site: ResourceSite, q: string) => {
    const trimmed = q.trim()
    if (trimmed && site.searchTemplate) {
      return site.searchTemplate.replace('{q}', encodeURIComponent(trimmed))
    }
    return site.baseUrl
  }

  const handleOpenActive = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    openPopupWindow(buildSiteUrl(activeSite, searchQuery))
  }

  const handleAddSite = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim() || !newUrl.trim()) return
    const normalizedUrl = /^https?:\/\//i.test(newUrl.trim())
      ? newUrl.trim()
      : `https://${newUrl.trim()}`
    const site: ResourceSite = {
      id: `custom-${Date.now()}`,
      name: newName.trim(),
      description: normalizedUrl,
      baseUrl: normalizedUrl,
    }
    const next = [...customSites, site]
    setCustomSites(next)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    setNewName('')
    setNewUrl('')
    setShowAddForm(false)
    setParams({ site: site.id })
  }

  const handleRemoveSite = (id: string) => {
    const next = customSites.filter((s) => s.id !== id)
    setCustomSites(next)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    if (activeSite.id === id) {
      setParams({ site: 'missav' })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">资源中心</h1>
          <p className="text-sm text-muted-foreground">
            输入番号或关键词，一键弹出独立浏览小窗查找与下载资源
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => openPopupWindow('https://missav.ai/weekly-hot')}
            className="gap-1.5"
          >
            <Flame className="size-4 text-amber-400" />
            打开 MissAV 周浏览榜
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowAddForm(!showAddForm)}
            className="gap-1.5"
          >
            <Plus className="size-4" />
            添加自定义网站
          </Button>
        </div>
      </div>

      {showAddForm ? (
        <form
          onSubmit={handleAddSite}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card/70 p-4"
        >
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="站点名称（如 JavDB）"
            className="w-44"
            required
          />
          <Input
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="站点网址（https://...）"
            className="flex-1 min-w-60"
            required
          />
          <Button type="submit" size="sm">
            保存站点
          </Button>
        </form>
      ) : null}

      {/* Search Bar */}
      <Card>
        <CardContent className="pt-6">
          <form
            onSubmit={handleOpenActive}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="输入番号或关键词（如 IPZZ-415），回车直接弹出窗口..."
              className="flex-1"
            />
            <Button type="submit" className="gap-2">
              <ExternalLink className="size-4" />
              在 {activeSite.name} 小窗打开
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Site Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {allSites.map((site) => {
          const url = buildSiteUrl(site, searchQuery)
          const isSelected = activeSite.id === site.id
          return (
            <Card
              key={site.id}
              className={`transition-colors ${
                isSelected ? 'border-primary/70 bg-primary/5' : ''
              }`}
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Globe className="size-4" />
                    </div>
                    <div>
                      <CardTitle className="text-base">{site.name}</CardTitle>
                      <CardDescription className="text-xs">
                        {site.description}
                      </CardDescription>
                    </div>
                  </div>
                  {site.id.startsWith('custom-') ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveSite(site.id)}
                      className="rounded p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                      title="移除站点"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="flex items-center gap-2">
                <Button
                  className="flex-1 gap-1.5"
                  onClick={() => {
                    setParams({ site: site.id })
                    openPopupWindow(url)
                  }}
                >
                  <ExternalLink className="size-4" />
                  弹出小窗打开
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Batch Code Extractor for Weekly Top 10 */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wand2 className="size-4 text-primary" />
            周榜批量番号提取（配合「打开 MissAV 周浏览榜」使用）
          </CardTitle>
          <CardDescription>
            在弹出的周榜页面全选复制（Ctrl+A / Ctrl+C）并粘贴到下方，自动识别所有番号并一键打开 TorrentKitty 搜磁力
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={3}
            placeholder="把包含番号的网页文本或列表粘贴到这里，自动提取所有番号（如 IPZZ-415, SONE-123）..."
            className="w-full rounded-lg border border-input bg-background/60 p-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />

          {extractedCodes.length > 0 ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  已识别 {extractedCodes.length} 个不重复番号（点击即可弹出 TorrentKitty 搜磁力）：
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPasteText('')}
                  className="h-7 text-xs"
                >
                  清空
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {extractedCodes.map((code) => (
                  <Button
                    key={code}
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      openPopupWindow(
                        `https://tw.torrentkitty.one/search/${encodeURIComponent(code)}/`,
                      )
                    }
                    className="gap-1.5"
                  >
                    <Magnet className="size-3.5 text-primary" />
                    {code}
                    <Badge variant="outline" className="ml-0.5 text-[10px]">
                      搜磁力
                    </Badge>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
