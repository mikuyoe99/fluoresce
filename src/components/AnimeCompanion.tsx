import React, { useEffect, useRef, useState } from 'react'
import { ImagePlus, RotateCcw, Sparkles, X } from 'lucide-react'

interface AnimeCompanionProps {
  isPlaying: boolean
  onClose?: () => void
}

const MOOD_LINES = [
  '一起看片超开心 ♪',
  '这波节奏完全跟上了！',
  '记得喝口水休息一下哦 ~',
  '高能名场面预警 ★',
  '今天也要元气满满呀 ♫',
]

const CUSTOM_AVATAR_KEY = 'fluoresce_companion_custom_img'
const MODE_KEY = 'fluoresce_companion_mode'
const LIVE2D_SCRIPT_ID = 'fluoresce-live2d-autoload'
const LIVE2D_CDN =
  'https://fastly.jsdelivr.net/gh/stevenjoezhang/live2d-widget@latest/autoload.js'

export function AnimeCompanion({ isPlaying, onClose }: AnimeCompanionProps) {
  const [mode, setMode] = useState<'live2d' | 'svg'>(
    () => (localStorage.getItem(MODE_KEY) as 'live2d' | 'svg') || 'live2d',
  )
  const [live2dError, setLive2dError] = useState(false)
  const [lineIdx, setLineIdx] = useState(0)
  const [customImg, setCustomImg] = useState<string>(
    () => localStorage.getItem(CUSTOM_AVATAR_KEY) || '',
  )
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    localStorage.setItem(MODE_KEY, mode)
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
        setMode('svg')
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
        setMode('svg')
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
          onClick={() => setMode('svg')}
          className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20 cursor-pointer"
        >
          切回跳舞立绘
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
            ? 'Live2D 资源加载失败，已切回本地立绘'
            : isPlaying
              ? MOOD_LINES[lineIdx]
              : '暂停休息中 ~'}
        </span>
        <button
          type="button"
          onClick={() => {
            setLive2dError(false)
            setMode('live2d')
          }}
          className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] hover:bg-white/20 cursor-pointer"
          title="切换为 Live2D 看板娘"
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
            title="恢复默认二次元看板娘"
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

      {/* Dancing Anime Girl */}
      <button
        type="button"
        onClick={handleClick}
        title="点击互动"
        className="relative flex h-44 w-36 items-end justify-center bg-transparent focus:outline-none cursor-pointer"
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

        {customImg ? (
          <img
            src={customImg}
            alt="Anime Companion"
            className={`max-h-40 w-auto object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)] ${
              isPlaying ? 'animate-anime-dance' : 'animate-anime-idle'
            }`}
          />
        ) : (
          <svg
            viewBox="0 0 160 210"
            className={`h-44 w-36 drop-shadow-[0_10px_18px_rgba(0,0,0,0.7)] ${
              isPlaying ? 'animate-anime-dance' : 'animate-anime-idle'
            }`}
          >
            <defs>
              <linearGradient id="hairGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a5b4fc" />
                <stop offset="55%" stopColor="#6366f1" />
                <stop offset="100%" stopColor="#4338ca" />
              </linearGradient>
              <linearGradient id="dressGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#312e81" />
                <stop offset="100%" stopColor="#1e1b4b" />
              </linearGradient>
              <linearGradient id="eyeGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#312e81" />
                <stop offset="60%" stopColor="#6366f1" />
                <stop offset="100%" stopColor="#f472b6" />
              </linearGradient>
            </defs>

            {/* Back Twin-Tails Hair */}
            <g className={isPlaying ? 'animate-hair-sway' : ''}>
              <path
                d="M52 46 C22 60, 14 112, 26 146 C36 132, 38 104, 48 80 Z"
                fill="url(#hairGrad)"
              />
              <path
                d="M108 46 C138 60, 146 112, 134 146 C124 132, 122 104, 112 80 Z"
                fill="url(#hairGrad)"
              />
              <circle cx="50" cy="48" r="5" fill="#f472b6" />
              <circle cx="110" cy="48" r="5" fill="#f472b6" />
            </g>

            {/* Slender Legs & Knee-High Socks */}
            <path d="M68 142 L65 196" stroke="#fde8dc" strokeWidth="9" strokeLinecap="round" />
            <path d="M92 142 L95 196" stroke="#fde8dc" strokeWidth="9" strokeLinecap="round" />
            <path d="M66 164 L65 196" stroke="#1e1b4b" strokeWidth="9.5" strokeLinecap="round" />
            <path d="M94 164 L95 196" stroke="#1e1b4b" strokeWidth="9.5" strokeLinecap="round" />
            <ellipse cx="64" cy="198" rx="6" ry="3.5" fill="#f472b6" />
            <ellipse cx="96" cy="198" rx="6" ry="3.5" fill="#f472b6" />

            {/* Left Arm + Pink Glowstick */}
            <g className={isPlaying ? 'animate-arm-left' : ''}>
              <path
                d="M62 92 C48 96, 36 88, 28 74"
                stroke="#fde8dc"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
              />
              <rect
                x="18"
                y="50"
                width="6"
                height="24"
                rx="3"
                transform="rotate(-22 21 62)"
                fill="#f472b6"
              />
            </g>

            {/* Right Arm + Cyan Glowstick */}
            <g className={isPlaying ? 'animate-arm-right' : ''}>
              <path
                d="M98 92 C112 96, 124 88, 132 74"
                stroke="#fde8dc"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
              />
              <rect
                x="136"
                y="50"
                width="6"
                height="24"
                rx="3"
                transform="rotate(22 139 62)"
                fill="#38bdf8"
              />
            </g>

            {/* Torso / Sailor Idol Outfit */}
            <path d="M64 84 L96 84 L100 116 L60 116 Z" fill="#f8fafc" />
            <path d="M63 84 L80 98 L97 84 Z" fill="#4f46e5" />
            <path d="M74 96 L86 96 L83 106 L77 106 Z" fill="#f472b6" />

            {/* Pleated Skirt */}
            <path
              d="M60 114 L100 114 L114 146 L46 146 Z"
              fill="url(#dressGrad)"
              stroke="#818cf8"
              strokeWidth="1.5"
            />
            <path d="M51 140 L109 140" stroke="#f472b6" strokeWidth="2.5" />

            {/* Neck & Refined Face */}
            <rect x="75" y="74" width="10" height="12" rx="4" fill="#fde8dc" />
            <path
              d="M54 44 C54 24, 106 24, 106 44 C106 64, 92 77, 80 78 C68 77, 54 64, 54 44 Z"
              fill="#fde8dc"
            />

            {/* Expressive Anime Eyes */}
            <g className="animate-anime-blink">
              <ellipse cx="67" cy="54" rx="5.5" ry="6.8" fill="url(#eyeGrad)" />
              <circle cx="65.5" cy="51.5" r="2" fill="#ffffff" />
              <circle cx="69" cy="57" r="1" fill="#ffffff" />
              <path d="M61 48 Q67 45 73 48" stroke="#1e1b4b" strokeWidth="1.8" fill="none" />

              <ellipse cx="93" cy="54" rx="5.5" ry="6.8" fill="url(#eyeGrad)" />
              <circle cx="91.5" cy="51.5" r="2" fill="#ffffff" />
              <circle cx="95" cy="57" r="1" fill="#ffffff" />
              <path d="M87 48 Q93 45 99 48" stroke="#1e1b4b" strokeWidth="1.8" fill="none" />
            </g>

            {/* Blush & Smile */}
            <ellipse cx="59" cy="62" rx="4.5" ry="2" fill="#fda4af" opacity="0.75" />
            <ellipse cx="101" cy="62" rx="4.5" ry="2" fill="#fda4af" opacity="0.75" />
            <path
              d={isPlaying ? 'M75 66 Q80 72 85 66' : 'M76 67 Q80 69 84 67'}
              stroke="#be123c"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
            />

            {/* Layered Front Hair */}
            <path
              d="M50 48 C50 20, 110 20, 110 48 C104 34, 96 34, 90 48 C86 35, 80 34, 75 49 C70 35, 62 36, 56 48 Z"
              fill="url(#hairGrad)"
            />
            <path d="M52 44 C48 62, 50 76, 56 84 C56 72, 56 58, 56 46 Z" fill="url(#hairGrad)" />
            <path d="M108 44 C112 62, 110 76, 104 84 C104 72, 104 58, 104 46 Z" fill="url(#hairGrad)" />
            <path
              d="M80 24 Q86 10 95 16 Q86 18 82 25"
              stroke="#818cf8"
              strokeWidth="2.5"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        )}
      </button>
    </div>
  )
}
