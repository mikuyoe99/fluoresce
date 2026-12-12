import React, { useRef, useState } from 'react'
import { ImagePlus, RotateCcw, Sparkles } from 'lucide-react'
import { Live2DAvatarSvg } from '@/components/Live2DAvatarSvg'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'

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
const SHOW_KEY = 'fluoresce_show_companion'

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

export function CompanionSettingsPage() {
  const [config, setConfig] = useState<CompanionConfig>(loadConfig)
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem(SHOW_KEY) !== '0',
  )
  const [urlDraft, setUrlDraft] = useState(config.customImg)
  const [linesDraft, setLinesDraft] = useState(config.lines.join('\n'))
  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const updateConfig = (patch: Partial<CompanionConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch }
      localStorage.setItem(CONFIG_KEY, JSON.stringify(next))
      return next
    })
    setSavedNotice('配置已保存，播放视频时立即生效')
    window.setTimeout(() => setSavedNotice(null), 2000)
  }

  const handleToggleEnabled = () => {
    const next = !enabled
    setEnabled(next)
    localStorage.setItem(SHOW_KEY, next ? '1' : '0')
    setSavedNotice(next ? '已开启播放器看板娘' : '已关闭播放器看板娘')
    window.setTimeout(() => setSavedNotice(null), 2000)
  }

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Sparkles className="size-6 text-primary" />
            看板娘配置
          </h1>
          <p className="text-sm text-muted-foreground">
            自定义播放器中的动漫陪伴角色样式、大小、位置与互动台词
          </p>
        </div>

        <Button
          variant={enabled ? 'default' : 'outline'}
          onClick={handleToggleEnabled}
        >
          {enabled ? '播放器看板娘：已开启' : '播放器看板娘：已关闭'}
        </Button>
      </div>

      {savedNotice ? (
        <div className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-2 text-xs text-primary">
          {savedNotice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">外观与行为设置</CardTitle>
            <CardDescription>
              所有修改实时持久化到本地，下次打开播放器即生效
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadImage}
            />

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
                  onClick={() => updateConfig({ mode: 'live2d' })}
                >
                  Live2D Widget
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  立绘大小 ({config.size}px)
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
                  className="flex-1"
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
                  应用链接
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-1.5"
                >
                  <ImagePlus className="size-4" />
                  上传图片
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                互动台词（每行一句）
              </label>
              <textarea
                rows={4}
                value={linesDraft}
                onChange={(e) => setLinesDraft(e.target.value)}
                onBlur={() => {
                  const parsed = linesDraft
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                  if (parsed.length > 0) updateConfig({ lines: parsed })
                }}
                className="w-full rounded-lg border border-input bg-background/60 p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="pt-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  localStorage.removeItem(CONFIG_KEY)
                  setConfig(DEFAULT_CONFIG)
                  setUrlDraft('')
                  setLinesDraft(DEFAULT_LINES.join('\n'))
                  setSavedNotice('已恢复默认配置')
                }}
                className="gap-1.5 text-muted-foreground"
              >
                <RotateCcw className="size-3.5" />
                恢复默认设置
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Live Preview Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">实时预览</CardTitle>
            <CardDescription>
              {config.mode === 'live2d'
                ? '当前选择：Live2D Widget 模式'
                : `停靠在${config.position === 'right' ? '右下角' : '左下角'}`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex min-h-[280px] flex-col items-center justify-end rounded-xl bg-black/80 p-4">
            {config.mode === 'live2d' ? (
              <div className="py-16 text-center text-xs text-muted-foreground">
                Live2D 模式将在进入视频播放器时自动加载可交互模型
              </div>
            ) : config.mode === 'custom' && config.customImg ? (
              <img
                src={config.customImg}
                alt="Companion Preview"
                style={{
                  height: `${Math.min(config.size, 260)}px`,
                  opacity: config.opacity / 100,
                }}
                className="animate-anime-dance w-auto rounded-2xl object-contain mix-blend-lighten"
              />
            ) : (
              <Live2DAvatarSvg
                isPlaying={true}
                outfit={config.mode === '2d-sailor' ? 'sailor' : 'bikini'}
                heightPx={Math.min(config.size, 260)}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
