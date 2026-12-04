// Presentational helpers only: no data fetching or app logic lives here.

export function HeroArt() {
  return (
    <svg
      className="hero-art"
      viewBox="0 0 420 220"
      role="img"
      aria-label="Live poll results illustration"
    >
      <defs>
        <linearGradient id="ha-bar" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#4f8cff" />
          <stop offset="1" stopColor="#a78bff" />
        </linearGradient>
        <linearGradient id="ha-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.04" />
        </linearGradient>
        <linearGradient id="ha-donut" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f8cff" />
          <stop offset="1" stopColor="#8b6bff" />
        </linearGradient>
      </defs>

      <ellipse cx="215" cy="170" rx="190" ry="34" fill="none" stroke="#8b6bff" strokeOpacity="0.25" />

      <g transform="rotate(-6 120 120)">
        <rect x="26" y="52" width="190" height="124" rx="18" fill="url(#ha-glass)" stroke="#fff" strokeOpacity="0.18" />
        <rect x="52" y="124" width="24" height="26" rx="6" fill="url(#ha-bar)" />
        <rect x="88" y="106" width="24" height="44" rx="6" fill="url(#ha-bar)" />
        <rect x="124" y="84" width="24" height="66" rx="6" fill="url(#ha-bar)" />
        <rect x="160" y="64" width="24" height="86" rx="6" fill="url(#ha-bar)" />
      </g>

      <g transform="rotate(-4 320 120)">
        <rect x="236" y="62" width="150" height="130" rx="18" fill="url(#ha-glass)" stroke="#fff" strokeOpacity="0.18" />
        <circle cx="311" cy="127" r="36" fill="none" stroke="url(#ha-donut)" strokeWidth="17" strokeDasharray="165 62" transform="rotate(-70 311 127)" />
        <circle cx="311" cy="127" r="36" fill="none" stroke="#ffffff" strokeOpacity="0.1" strokeWidth="17" strokeDasharray="0 165 62 0" transform="rotate(-70 311 127)" />
      </g>

      <g>
        <rect x="290" y="14" width="76" height="30" rx="10" fill="#1a1838" stroke="#fff" strokeOpacity="0.18" />
        <circle cx="308" cy="29" r="5" fill="#34d399" />
        <text x="320" y="34" fill="#f2f1ff" fontSize="14" fontWeight="600" fontFamily="inherit">Live</text>
      </g>

      <path d="M18 70 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z" fill="#8b6bff" />
    </svg>
  )
}

// Donut chart for the vote distribution. Segments are derived from the data passed in.
export function Donut({ segments, total, label = 'votes' }) {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={`Vote distribution, ${total} ${label}`}>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="16" />
        {total > 0 &&
          segments.map((segment, index) => {
            const length = (segment.value / total) * circumference
            const circle = (
              <circle
                key={segment.key ?? index}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth="16"
                strokeDasharray={`${Math.max(length - 2, 0)} ${circumference}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 70 70)"
              />
            )
            offset += length
            return circle
          })}
      </svg>

      <div className="donut-center">
        <strong>{total}</strong>
        <span>{label}</span>
      </div>
    </div>
  )
}
