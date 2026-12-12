import React, { useEffect, useRef, useState } from 'react'
import { ImagePlus, RotateCcw, Settings, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Live2DAvatarSvg } from '@/components/Live2DAvatarSvg'

interface AnimeCompanionProps {
  isPlaying: boolean
  onClose?: () => void
}

interface CompanionConfig {
  mode: '2d-bikini' | '2d-sailor' | 'live2d' | 'custom'
  size: number
  opacity: number
  position: 'right' | 'left'
  customImg: string
  lines: string[]
}

const DEFAULT_LINES = [
  '慢慢看，我在这里陪着你呢 ♪',
  '这一段很有意思吧？',
  '别忘了喝口水，照顾好自己 ~',
  '遇到高能画面可以按 B 打个书签 ★',
  '今天也要保持好心情哦 ♫',
]

const CONFIG_KEY = 'fluoresce_companion_config_v3'
const LIVE2D_SCRIPT_ID = 'fluoresce-live2d-autoload'
const LIVE2D_CDN =
  'https://fastly.jsdelivr.net/gh/stevenjoezhang/live2d-widget@latest/autoload.js'

const DEFAULT_CONFIG: CompanionConfig = {
  mode: '2d-bikini',
  size: 230,
  opacity: 100,
  position: 'right',
  customImg: '',
  lines: DEFAULT_LINES,
}

function loadConfig(): CompanionConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (!raw) return DEFAULT_CONFIG
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<CompanionConfig>) }
  } catch {
    return DEFAULT_CONFIG
  }
}

export function AnimeCompanion({ isPlaying, onClose }: AnimeCompanionProps) {
  const [config, setConfig] = useState<CompanionConfig>(loadConfig)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [live2dError, setLive2dError] = useState(false)
  const [lineIdx, setLineIdx] = useState(0)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 })
  const [urlDraft, setUrlDraft] = useState(config.customImg)
  const [linesDraft, setLinesDraft] = useState(config.lines.join('\n'))
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const updateConfig = (patch: Partial<CompanionConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch }
      localStorage.setItem(CONFIG_KEY, JSON.stringify(next))
      return next
    })
  }

  useEffect(() => {
    if (config.mode === 'live2d') return
    const onMouseMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2
      const ny = (e.clientY / window.innerHeight - 0.5) * 2
      setTilt({
        rx: Number((-ny * 7).toFixed(2)),
        ry: Number((nx * 9).toFixed(2)),
      })
    }
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    return () => window.removeEventListener('mousemove', onMouseMove)
  }, [config.mode])

  useEffect(() => {
    const waifu = document.getElementById('waifu')
    const toggle = document.getElementById('waifu-toggle')

    if (config.mode !== 'live2d') {
      if (waifu) waifu.style.display = 'none'
      if (toggle) toggle.style.display = 'none'
      return
    }

    if (waifu) waifu.style.display = ''
    if (toggle) toggle.style.display = ''

    if (!document.getElementById(LIVE2D_SCRIPT_ID)) {
      const script = document.createElement('script')
      script.id = LIVE2D_SCRIPT_ID
      script.src = LIVE2D_CDN
      script.async = true
      script.onerror = () => {
        setLive2dError(true)
        updateConfig({ mode: '2d-bikini' })
      }
      document.body.appendChild(script)
    }

    return () => {
      const w = document.getElementById('waifu')
      const t = document.getElementById('waifu-toggle')
      if (w) w.style.display = 'none'
      if (t) t.style.display = 'none'
    }
  }, [config.mode])

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateConfig({ customImg: reader.result, mode: 'custom' })
        setUrlDraft('')
      }
    }
    reader.readAsDataURL(file)
  }

  const lines = config.lines.length > 0 ? config.lines : DEFAULT_LINES
  const posClass = config.position === 'left' ? 'left-5 items-start' : 'right-5 items-end'

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadImage}
      />

      {config.mode === 'live2d' ? (
        <div className="pointer-events-auto fixed right-4 bottom-12 z-40 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-xs text-white backdrop-blur-md">
          <Sparkles className="size-3.5 text-primary" />
          <span>Live2D 看板娘</span>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded-full p-1 text-white/75 hover:bg-white/15 hover:text-white cursor-pointer"
            title="配置看板娘"
          >
            <Settings className="size-3.5" />
          </button>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-0.5 text-white/60 hover:bg-white/15 hover:text-white cursor-pointer"
              title="隐藏看板娘"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
      ) : (
        <div
          className={`pointer-events-auto fixed bottom-16 z-30 flex flex-col gap-1.5 select-none ${posClass}`}
        >
          {/* Speech Bubble + Controls */}
          <div className="relative flex items-center gap-1.5 rounded-2xl border border-primary/40 bg-black/75 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-md">
            <span>
              {live2dError
                ? 'Live2D 资源加载失败，已切回本地立绘'
                : isPlaying
                  ? lines[lineIdx % lines.length]
                  : '暂停休息中，等你回来 ~'}
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-full p-0.5 text-white/70 hover:bg-white/15 hover:text-white cursor-pointer"
              title="配置看板娘"
            >
              <Settings className="size-3.5" />
            </button>
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-0.5 text-white/60 hover:bg-white/15 hover:text-white cursor-pointer"
                title="隐藏看板娘"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>

          {/* Live2D-style Parallax + Breathing/Dancing Standee */}
          <button
            type="button"
            onClick={() => setLineIdx((prev) => (prev + 1) % lines.length)}
            title="点击切换台词"
            style={{
              transform: `perspective(600px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              transition: 'transform 0.15s ease-out',
              opacity: config.opacity / 100,
            }}
            className="relative flex items-end justify-center bg-transparent focus:outline-none cursor-pointer"
          >
            {isPlaying ? (
              <>
                <span className="animate-note-1 pointer-events-none absolute top-2 left-2 text-base text-pink-400">
                  ♪
                </span>
                <span className="animate-note-2 pointer-events-none absolute top-6 right-1 text-base text-sky-300">
                  ♫
                </span>
              </>
            ) : null}

            {config.mode === 'custom' && config.customImg ? (
              <img
                src={config.customImg}
                alt="Anime Companion"
                style={{ height: `${config.size}px` }}
                className={`w-auto rounded-2xl object-contain mix-blend-lighten drop-shadow-[0_12px_24px_rgba(99,102,241,0.35)] ${
                  isPlaying ? 'animate-anime-dance' : 'animate-anime-idle'
                }`}
              />
            ) : (
              <Live2DAvatarSvg
                isPlaying={isPlaying}
                outfit={config.mode === '2d-sailor' ? 'sailor' : 'bikini'}
                heightPx={config.size}
              />
            )}
          </button>
        </div>
      )}

      {/* Companion Settings Modal */}
      {settingsOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">看板娘个性化配置</h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                显示模式
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={config.mode === '2d-bikini' ? 'default' : 'outline'}
                  onClick={() => updateConfig({ mode: '2d-bikini' })}
                >
                  2D 比基尼御姐
                </Button>
                <Button
                  size="sm"
                  variant={config.mode === '2d-sailor' ? 'default' : 'outline'}
                  onClick={() => updateConfig({ mode: '2d-sailor' })}
                >
                  2D 偶像水手服
                </Button>
                <Button
                  size="sm"
                  variant={config.mode === 'live2d' ? 'default' : 'outline'}
                  onClick={() => {
                    setLive2dError(false)
                    updateConfig({ mode: 'live2d' })
                  }}
                >
                  Live2D Widget
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  大小 ({config.size}px)
                </label>
                <input
                  type="range"
                  min={140}
                  max={340}
                  value={config.size}
                  onChange={(e) =>
                    updateConfig({ size: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  透明度 ({config.opacity}%)
                </label>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={config.opacity}
                  onChange={(e) =>
                    updateConfig({ opacity: Number(e.target.value) })
                  }
                  className="w-full accent-primary"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                停靠位置
              </label>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={config.position === 'right' ? 'default' : 'outline'}
                  onClick={() => updateConfig({ position: 'right' })}
                >
                  右下角
                </Button>
                <Button
                  size="sm"
                  variant={config.position === 'left' ? 'default' : 'outline'}
                  onClick={() => updateConfig({ position: 'left' })}
                >
                  左下角
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                内置立绘皮肤
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={
                    (config.customImg || '/companion-summer.jpg') ===
                    '/companion-summer.jpg'
                      ? 'default'
                      : 'outline'
                  }
                  onClick={() =>
                    updateConfig({
                      customImg: '/companion-summer.jpg',
                      mode: 'custom',
                    })
                  }
                >
                  夏日比基尼御姐
                </Button>
                <Button
                  size="sm"
                  variant={
                    config.customImg === '/companion-oneesan.jpg'
                      ? 'default'
                      : 'outline'
                  }
                  onClick={() =>
                    updateConfig({
                      customImg: '/companion-oneesan.jpg',
                      mode: 'custom',
                    })
                  }
                >
                  优雅礼服御姐
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                自定义立绘 / 动态 GIF（支持本地上传或图片 URL）
              </label>
              <div className="flex gap-2">
                <Input
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder="粘贴图片 / GIF 链接..."
                  className="h-8 flex-1"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (urlDraft.trim()) {
                      updateConfig({
                        customImg: urlDraft.trim(),
                        mode: 'custom',
                      })
                    }
                  }}
                >
                  应用
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  title="上传本地图片"
                >
                  <ImagePlus className="size-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                互动台词（每行一句）
              </label>
              <textarea
                rows={3}
                value={linesDraft}
                onChange={(e) => setLinesDraft(e.target.value)}
                onBlur={() => {
                  const parsed = linesDraft
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                  if (parsed.length > 0) updateConfig({ lines: parsed })
                }}
                className="w-full rounded-lg border border-input bg-background/60 p-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  localStorage.removeItem(CONFIG_KEY)
                  setConfig(DEFAULT_CONFIG)
                  setUrlDraft('')
                  setLinesDraft(DEFAULT_LINES.join('\n'))
                }}
                className="gap-1.5 text-muted-foreground"
              >
                <RotateCcw className="size-3.5" />
                恢复默认
              </Button>
              <Button size="sm" onClick={() => setSettingsOpen(false)}>
                完成
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
