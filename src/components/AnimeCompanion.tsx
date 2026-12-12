import React, { useEffect, useRef, useState } from 'react'
import { ImagePlus, RotateCcw, Sparkles, X } from 'lucide-react'

interface AnimeCompanionProps {
  isPlaying: boolean
  onClose?: () => void
}

const MOOD_LINES = [
  '慢慢看，我在这里陪着你呢 ♪',
  '这一段很有意思吧？',
  '别忘了喝口水，照顾好自己 ~',
  '遇到高能画面可以按 B 打个书签 ★',
  '今天也要保持好心情哦 ♫',
]

const CUSTOM_AVATAR_KEY = 'fluoresce_companion_custom_img'
const MODE_KEY = 'fluoresce_companion_mode_v2'
const LIVE2D_SCRIPT_ID = 'fluoresce-live2d-autoload'
const LIVE2D_CDN =
  'https://fastly.jsdelivr.net/gh/stevenjoezhang/live2d-widget@latest/autoload.js'

export function AnimeCompanion({ isPlaying, onClose }: AnimeCompanionProps) {
  const [mode, setMode] = useState<'oneesan' | 'live2d'>(
    () => (localStorage.getItem(MODE_KEY) as 'oneesan' | 'live2d') || 'oneesan',
  )
  const [live2dError, setLive2dError] = useState(false)
  const [lineIdx, setLineIdx] = useState(0)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 })
  const [customImg, setCustomImg] = useState<string>(
    () => localStorage.getItem(CUSTOM_AVATAR_KEY) || '',
  )
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    localStorage.setItem(MODE_KEY, mode)
  }, [mode])

  // Live2D-style mouse parallax tracking for the standee
  useEffect(() => {
    if (mode !== 'oneesan') return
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
  }, [mode])

  useEffect(() => {
    const waifu = document.getElementById('waifu')
    const toggle = document.getElementById('waifu-toggle')

    if (mode !== 'live2d') {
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
        setMode('oneesan')
      }
      document.body.appendChild(script)
    }

    return () => {
      const w = document.getElementById('waifu')
      const t = document.getElementById('waifu-toggle')
      if (w) w.style.display = 'none'
      if (t) t.style.display = 'none'
    }
  }, [mode])

  const handleClick = () => {
    setLineIdx((prev) => (prev + 1) % MOOD_LINES.length)
  }

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomImg(reader.result)
        localStorage.setItem(CUSTOM_AVATAR_KEY, reader.result)
        setMode('oneesan')
      }
    }
    reader.readAsDataURL(file)
  }

  if (mode === 'live2d') {
    return (
      <div className="pointer-events-auto fixed right-4 bottom-12 z-40 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-1 text-xs text-white backdrop-blur-md">
        <Sparkles className="size-3.5 text-primary" />
        <span>Live2D 看板娘</span>
        <button
          type="button"
          onClick={() => setMode('oneesan')}
          className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20 cursor-pointer"
        >
          切回御姐立绘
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
    )
  }

  return (
    <div className="pointer-events-auto fixed right-5 bottom-16 z-30 flex flex-col items-end gap-1.5 select-none">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadImage}
      />

      {/* Speech Bubble + Controls */}
      <div className="relative flex items-center gap-1.5 rounded-2xl border border-primary/40 bg-black/75 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-md">
        <span>
          {live2dError
            ? 'Live2D 资源加载失败，已切回御姐立绘'
            : isPlaying
              ? MOOD_LINES[lineIdx]
              : '暂停休息中，等你回来 ~'}
        </span>
        <button
          type="button"
          onClick={() => {
            setLive2dError(false)
            setMode('live2d')
          }}
          className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] hover:bg-white/20 cursor-pointer"
          title="切换为 Live2D Widget"
        >
          Live2D
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-full p-0.5 text-white/60 hover:bg-white/15 hover:text-white cursor-pointer"
          title="上传自定义立绘 / GIF"
        >
          <ImagePlus className="size-3" />
        </button>
        {customImg ? (
          <button
            type="button"
            onClick={() => {
              setCustomImg('')
              localStorage.removeItem(CUSTOM_AVATAR_KEY)
            }}
            className="rounded-full p-0.5 text-white/60 hover:bg-white/15 hover:text-white cursor-pointer"
            title="恢复默认御姐立绘"
          >
            <RotateCcw className="size-3" />
          </button>
        ) : null}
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
        onClick={handleClick}
        title="点击互动"
        style={{
          transform: `perspective(600px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: 'transform 0.15s ease-out',
        }}
        className="relative flex h-56 w-44 items-end justify-center bg-transparent focus:outline-none cursor-pointer"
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

        <img
          src={customImg || '/companion-oneesan.jpg'}
          alt="Anime Companion"
          className={`h-52 w-auto rounded-2xl object-contain mix-blend-lighten drop-shadow-[0_12px_24px_rgba(99,102,241,0.35)] ${
            isPlaying ? 'animate-anime-dance' : 'animate-anime-idle'
          }`}
        />
      </button>
    </div>
  )
}
