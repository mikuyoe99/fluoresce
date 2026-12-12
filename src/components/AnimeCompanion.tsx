import { useState } from 'react'
import { X } from 'lucide-react'

interface AnimeCompanionProps {
  isPlaying: boolean
  onClose?: () => void
}

const MOOD_LINES = [
  '一起看片超开心 ♪',
  '这波节奏跟上了！',
  '记得喝口水休息一下哦 ~',
  '高能名场面预警 ★',
  '情绪价值拉满中 ♫',
]

export function AnimeCompanion({ isPlaying, onClose }: AnimeCompanionProps) {
  const [lineIdx, setLineIdx] = useState(0)

  const handleClick = () => {
    setLineIdx((prev) => (prev + 1) % MOOD_LINES.length)
  }

  return (
    <div className="pointer-events-auto fixed right-5 bottom-16 z-30 flex flex-col items-end gap-1.5 select-none">
      {/* Speech Bubble */}
      <div className="relative flex items-center gap-1.5 rounded-2xl border border-primary/40 bg-black/75 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-md">
        <span>{isPlaying ? MOOD_LINES[lineIdx] : '暂停休息中 ~'}</span>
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

      {/* Dancing Anime Character */}
      <button
        type="button"
        onClick={handleClick}
        title="点击互动"
        className="relative flex size-32 items-end justify-center bg-transparent focus:outline-none cursor-pointer"
      >
        {isPlaying ? (
          <>
            <span className="animate-note-1 pointer-events-none absolute top-2 left-3 text-sm text-pink-400">
              ♪
            </span>
            <span className="animate-note-2 pointer-events-none absolute top-4 right-2 text-sm text-indigo-300">
              ♫
            </span>
          </>
        ) : null}

        <svg
          viewBox="0 0 140 140"
          className={`h-28 w-28 drop-shadow-[0_8px_16px_rgba(0,0,0,0.65)] ${
            isPlaying ? 'animate-anime-dance' : 'animate-anime-idle'
          }`}
        >
          {/* Twin tails */}
          <path
            d="M38 55 C20 68, 18 98, 28 112 C34 102, 36 86, 42 74 Z"
            fill="#6366f1"
          />
          <path
            d="M102 55 C120 68, 122 98, 112 112 C106 102, 104 86, 98 74 Z"
            fill="#6366f1"
          />

          {/* Left Arm + Glowstick */}
          <g className={isPlaying ? 'animate-arm-left' : ''}>
            <path
              d="M48 92 L26 76"
              stroke="#fde6d8"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <rect
              x="16"
              y="56"
              width="6"
              height="22"
              rx="3"
              transform="rotate(-25 19 67)"
              fill="#f472b6"
            />
          </g>

          {/* Right Arm + Glowstick */}
          <g className={isPlaying ? 'animate-arm-right' : ''}>
            <path
              d="M92 92 L114 76"
              stroke="#fde6d8"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <rect
              x="118"
              y="56"
              width="6"
              height="22"
              rx="3"
              transform="rotate(25 121 67)"
              fill="#38bdf8"
            />
          </g>

          {/* Skirt / Dress */}
          <path
            d="M52 88 L88 88 L98 122 L42 122 Z"
            fill="#4f46e5"
            stroke="#c7d2fe"
            strokeWidth="2"
          />
          <path d="M56 88 L84 88 L82 96 L58 96 Z" fill="#f472b6" />

          {/* Legs */}
          <rect x="55" y="120" width="8" height="14" rx="4" fill="#fde6d8" />
          <rect x="77" y="120" width="8" height="14" rx="4" fill="#fde6d8" />

          {/* Head */}
          <circle cx="70" cy="56" r="27" fill="#fde6d8" />

          {/* Hair Bangs */}
          <path
            d="M42 54 C42 30, 98 30, 98 54 C90 42, 82 40, 74 48 C68 38, 56 42, 42 54 Z"
            fill="#818cf8"
          />

          {/* Cat Ears */}
          <polygon points="44,36 38,16 56,28" fill="#6366f1" />
          <polygon points="96,36 102,16 84,28" fill="#6366f1" />
          <polygon points="45,33 41,21 52,28" fill="#f9a8d4" />
          <polygon points="95,33 99,21 88,28" fill="#f9a8d4" />

          {/* Eyes */}
          <ellipse cx="58" cy="60" rx="4.5" ry="5.5" fill="#1e1b4b" />
          <ellipse cx="82" cy="60" rx="4.5" ry="5.5" fill="#1e1b4b" />
          <circle cx="59.5" cy="58" r="1.8" fill="#ffffff" />
          <circle cx="83.5" cy="58" r="1.8" fill="#ffffff" />

          {/* Blush */}
          <ellipse cx="49" cy="67" rx="4.5" ry="2.2" fill="#fda4af" opacity="0.8" />
          <ellipse cx="91" cy="67" rx="4.5" ry="2.2" fill="#fda4af" opacity="0.8" />

          {/* Smile */}
          <path
            d={isPlaying ? 'M64 69 Q70 76 76 69' : 'M65 70 Q70 73 75 70'}
            stroke="#be123c"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      </button>
    </div>
  )
}
