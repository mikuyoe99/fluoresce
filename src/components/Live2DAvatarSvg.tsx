import { useEffect, useState } from 'react'

interface Live2DAvatarSvgProps {
  isPlaying: boolean
  outfit: 'bikini' | 'sailor'
  heightPx: number
}

export function Live2DAvatarSvg({
  isPlaying,
  outfit,
  heightPx,
}: Live2DAvatarSvgProps) {
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 })

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2
      const ny = (e.clientY / window.innerHeight - 0.5) * 2
      setEyeOffset({
        x: Math.max(-2.6, Math.min(2.6, nx * 2.8)),
        y: Math.max(-2.0, Math.min(2.0, ny * 2.2)),
      })
    }
    window.addEventListener('mousemove', onMove, { passive: true })
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  const isBikini = outfit === 'bikini'

  return (
    <svg
      viewBox="0 0 180 260"
      style={{ height: `${heightPx}px` }}
      className={`w-auto select-none drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)] ${
        isPlaying ? 'animate-anime-dance' : 'animate-anime-idle'
      }`}
    >
      <defs>
        <linearGradient id="l2dHair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c4b5fd" />
          <stop offset="50%" stopColor="#7c3aed" />
          <stop offset="100%" stopColor="#4c1d95" />
        </linearGradient>
        <linearGradient id="l2dSkin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff1e6" />
          <stop offset="100%" stopColor="#fcd9c4" />
        </linearGradient>
        <linearGradient id="l2dEye" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b0764" />
          <stop offset="55%" stopColor="#7c3aed" />
          <stop offset="100%" stopColor="#f472b6" />
        </linearGradient>
      </defs>

      {/* Flowing Back Hair */}
      <g className={isPlaying ? 'animate-hair-sway' : ''}>
        <path
          d="M52 52 C24 85, 22 150, 36 196 C48 178, 52 140, 58 102 Z"
          fill="url(#l2dHair)"
          stroke="#2e1065"
          strokeWidth="1.5"
        />
        <path
          d="M128 52 C156 85, 158 150, 144 196 C132 178, 128 140, 122 102 Z"
          fill="url(#l2dHair)"
          stroke="#2e1065"
          strokeWidth="1.5"
        />
        <path
          d="M62 62 C55 110, 58 158, 66 190 L114 190 C122 158, 125 110, 118 62 Z"
          fill="#5b21b6"
        />
      </g>

      {/* Slender 2D Legs */}
      <path
        d="M78 168 C74 198, 72 225, 70 248"
        stroke="url(#l2dSkin)"
        strokeWidth="11"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M102 168 C106 198, 108 225, 110 248"
        stroke="url(#l2dSkin)"
        strokeWidth="11"
        strokeLinecap="round"
        fill="none"
      />
      {!isBikini ? (
        <>
          <path
            d="M73 205 L70 248"
            stroke="#1e1b4b"
            strokeWidth="11.5"
            strokeLinecap="round"
          />
          <path
            d="M107 205 L110 248"
            stroke="#1e1b4b"
            strokeWidth="11.5"
            strokeLinecap="round"
          />
        </>
      ) : null}

      {/* Left Arm */}
      <g
        className={isPlaying ? 'animate-arm-left' : ''}
        style={{ transformOrigin: '66px 104px' }}
      >
        <path
          d="M66 104 C50 112, 38 102, 30 84"
          stroke="url(#l2dSkin)"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="29" cy="82" r="4.5" fill="#fcd9c4" />
      </g>

      {/* Right Arm */}
      <g
        className={isPlaying ? 'animate-arm-right' : ''}
        style={{ transformOrigin: '114px 104px' }}
      >
        <path
          d="M114 104 C130 112, 142 102, 150 84"
          stroke="url(#l2dSkin)"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="151" cy="82" r="4.5" fill="#fcd9c4" />
      </g>

      {/* Torso */}
      <path
        d="M70 96 C66 112, 72 128, 74 142 C72 154, 68 164, 68 172 L112 172 C112 164, 108 154, 106 142 C108 128, 114 112, 110 96 Z"
        fill="url(#l2dSkin)"
        stroke="#e2a68d"
        strokeWidth="1.2"
      />

      {isBikini ? (
        <g>
          {/* Stylish Violet Bikini Top */}
          <path
            d="M69 108 C70 122, 84 126, 89 114 C94 126, 110 122, 111 108 C104 104, 96 105, 90 111 C84 105, 76 104, 69 108 Z"
            fill="#db2777"
            stroke="#831843"
            strokeWidth="1.3"
          />
          <path d="M74 106 L80 90" stroke="#db2777" strokeWidth="2" />
          <path d="M106 106 L100 90" stroke="#db2777" strokeWidth="2" />
          {/* Bikini Bottom + Sheer Pareo Ribbon */}
          <path
            d="M68 158 Q90 166 112 158 L106 174 Q90 178 74 174 Z"
            fill="#db2777"
            stroke="#831843"
            strokeWidth="1.3"
          />
          <path
            d="M66 158 Q90 164 114 158 L122 190 Q90 184 58 190 Z"
            fill="#f472b6"
            opacity="0.32"
          />
        </g>
      ) : (
        <g>
          {/* Sailor Idol Outfit */}
          <path d="M68 96 L112 96 L108 134 L72 134 Z" fill="#f8fafc" />
          <path d="M68 96 L90 112 L112 96 Z" fill="#4f46e5" />
          <path d="M84 110 L96 110 L93 122 L87 122 Z" fill="#f472b6" />
          <path
            d="M70 134 L110 134 L124 172 L56 172 Z"
            fill="#312e81"
            stroke="#818cf8"
            strokeWidth="1.4"
          />
        </g>
      )}

      {/* Neck & Collarbone */}
      <rect x="84" y="80" width="12" height="18" rx="5" fill="url(#l2dSkin)" />

      {/* Face */}
      <path
        d="M62 48 C62 24, 118 24, 118 48 C118 70, 102 84, 90 85 C78 84, 62 70, 62 48 Z"
        fill="url(#l2dSkin)"
        stroke="#e2a68d"
        strokeWidth="1.2"
      />

      {/* Eyes with Mouse Tracking & Blink */}
      <g className="animate-anime-blink" style={{ transformOrigin: '90px 58px' }}>
        {/* Eye Whites */}
        <ellipse cx="75" cy="58" rx="7" ry="8" fill="#ffffff" />
        <ellipse cx="105" cy="58" rx="7" ry="8" fill="#ffffff" />

        {/* Tracking Irises */}
        <g transform={`translate(${eyeOffset.x}, ${eyeOffset.y})`}>
          <ellipse cx="75" cy="58" rx="5.2" ry="6.5" fill="url(#l2dEye)" />
          <circle cx="73.2" cy="55.5" r="2" fill="#ffffff" />
          <circle cx="77" cy="61" r="1.1" fill="#ffffff" />

          <ellipse cx="105" cy="58" rx="5.2" ry="6.5" fill="url(#l2dEye)" />
          <circle cx="103.2" cy="55.5" r="2" fill="#ffffff" />
          <circle cx="107" cy="61" r="1.1" fill="#ffffff" />
        </g>

        {/* Eyelashes */}
        <path
          d="M67 52 Q75 47 83 52"
          stroke="#2e1065"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M97 52 Q105 47 113 52"
          stroke="#2e1065"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* Blush & Mouth */}
      <ellipse cx="67" cy="67" rx="5" ry="2.2" fill="#fb7185" opacity="0.65" />
      <ellipse cx="113" cy="67" rx="5" ry="2.2" fill="#fb7185" opacity="0.65" />
      {isPlaying ? (
        <path
          d="M84 72 Q90 79 96 72 Q90 74 84 72 Z"
          fill="#e11d48"
          stroke="#9f1239"
          strokeWidth="1"
        />
      ) : (
        <path
          d="M85 73 Q90 76 95 73"
          stroke="#9f1239"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
      )}

      {/* Front Hair Bangs & Side Locks */}
      <path
        d="M58 52 C58 20, 122 20, 122 52 C114 36, 106 38, 100 54 C96 38, 90 36, 84 54 C79 38, 70 38, 64 54 Z"
        fill="url(#l2dHair)"
        stroke="#2e1065"
        strokeWidth="1.3"
      />
      <path
        d="M60 48 C56 72, 58 92, 64 104 C65 86, 65 68, 65 52 Z"
        fill="url(#l2dHair)"
      />
      <path
        d="M120 48 C124 72, 122 92, 116 104 C115 86, 115 68, 115 52 Z"
        fill="url(#l2dHair)"
      />
      {/* Hair Clip */}
      <rect
        x="105"
        y="36"
        width="10"
        height="3.5"
        rx="1.5"
        transform="rotate(20 110 37)"
        fill="#f472b6"
      />
    </svg>
  )
}
