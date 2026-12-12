import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Film, Loader2, Radio, Sparkles } from 'lucide-react'
import { AnimeCompanion } from '@/components/AnimeCompanion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

interface BtFileInfo {
  index: number
  name: string
  length: number
  isVideo: boolean
}

export function BtPlayerPage() {
  const { infoHash } = useParams<{ infoHash: string }>()
  const navigate = useNavigate()
  const [selectedFileIdx, setSelectedFileIdx] = useState<number | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [showCompanion, setShowCompanion] = useState(
    () => localStorage.getItem('fluoresce_show_companion') !== '0',
  )

  const { data } = useQuery({
    queryKey: ['bt-files', infoHash],
    enabled: Boolean(infoHash),
    refetchInterval: (q) => (q.state.data?.ready ? 5_000 : 1_500),
    queryFn: async () => {
      const res = await fetch(`/api/bt/files/${infoHash}`)
      if (!res.ok) throw new Error('未找到磁力任务')
      return (await res.json()) as {
        ready: boolean
        name: string
        progress: number
        downloadSpeed: number
        numPeers: number
        files: BtFileInfo[]
      }
    },
  })

  useEffect(() => {
    if (data?.ready && data.files.length > 0 && selectedFileIdx === null) {
      setSelectedFileIdx(data.files[0].index)
    }
  }, [data, selectedFileIdx])

  const streamUrl =
    infoHash && selectedFileIdx !== null
      ? `/api/bt/stream/${infoHash}?fileIndex=${selectedFileIdx}`
      : null

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/80 px-4 py-3 backdrop-blur-md">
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
            {data?.name || '磁力边下边播'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.files && data.files.length > 1 ? (
            <label className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-xs">
              <Film className="size-3.5 text-white/70" />
              <select
                value={selectedFileIdx ?? ''}
                onChange={(e) => setSelectedFileIdx(Number(e.target.value))}
                className="max-w-xs bg-transparent text-white outline-none"
              >
                {data.files
                  .filter((f) => f.isVideo)
                  .map((f) => (
                    <option
                      key={f.index}
                      value={f.index}
                      className="bg-zinc-900"
                    >
                      {f.name}
                    </option>
                  ))}
              </select>
            </label>
          ) : null}

          <Button
            size="sm"
            variant={showCompanion ? 'secondary' : 'ghost'}
            onClick={() => {
              const next = !showCompanion
              setShowCompanion(next)
              localStorage.setItem('fluoresce_show_companion', next ? '1' : '0')
            }}
            className="gap-1 text-white/90 hover:bg-white/10"
          >
            <Sparkles className="size-3.5" />
            看板娘
          </Button>

          <Badge variant="outline" className="border-white/20 text-white/80">
            <Radio className="mr-1 size-3" />
            {data
              ? `${data.progress}% · ${Math.round(data.downloadSpeed / 1024)} KB/s · ${data.numPeers} 节点`
              : '连接中...'}
          </Badge>
        </div>
      </header>

      <div className="relative flex flex-1 items-center justify-center">
        {!data?.ready || !streamUrl ? (
          <div className="flex flex-col items-center gap-3 p-8 text-center">
            <Loader2 className="size-8 animate-spin text-primary" />
            <p className="text-sm text-white/90">
              正在从 BT 节点解析磁力元数据并缓冲首帧，无需等待全部下载...
            </p>
            <p className="text-xs text-white/50">
              已连接 {data?.numPeers ?? 0} 个节点
            </p>
          </div>
        ) : (
          <video
            key={streamUrl}
            src={streamUrl}
            controls
            autoPlay
            playsInline
            onPlaying={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            className="max-h-[calc(100vh-64px)] w-full max-w-7xl outline-none"
          />
        )}
      </div>

      {showCompanion ? (
        <AnimeCompanion
          isPlaying={isPlaying}
          onClose={() => {
            setShowCompanion(false)
            localStorage.setItem('fluoresce_show_companion', '0')
          }}
        />
      ) : null}
    </div>
  )
}
