import { useId } from 'react'

/** Daybreak: a rising 04:00 sun with dial arcs over living water. The same mark is in public/icon.svg. */
export function Logo() {
  const id = useId()
  const clip = `${id}-clip`
  const sky = `${id}-sky`
  const sun = `${id}-sun`
  const water = `${id}-water`

  return (
    <span className="logo" role="img" aria-label="Lifemaxxxing">
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <clipPath id={clip}>
            <circle cx="32" cy="32" r="26.5" />
          </clipPath>
          <linearGradient id={sky} x1="32" y1="6" x2="32" y2="38" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fff" stopOpacity="0.16" />
            <stop offset="1" stopColor="var(--a)" stopOpacity="0.04" />
          </linearGradient>
          <linearGradient id={sun} x1="32" y1="22" x2="32" y2="41" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fff" />
            <stop offset="0.32" stopColor="var(--w)" />
            <stop offset="1" stopColor="var(--w)" />
          </linearGradient>
          <linearGradient id={water} x1="32" y1="36" x2="32" y2="60" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--wt)" />
            <stop offset="1" stopColor="var(--p)" />
          </linearGradient>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <circle cx="32" cy="32" r="26.5" fill={`url(#${sky})`} />
          <path d="M13 35 A19 19 0 0 1 51 35" stroke="#fff" strokeOpacity="0.22" strokeWidth="2" strokeLinecap="round" />
          <path d="M18.5 35 A13.5 13.5 0 0 1 45.5 35" stroke="var(--a)" strokeOpacity="0.52" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="32" cy="35" r="9.8" fill={`url(#${sun})`} />
          <path d="M4 37.5 Q18 32 32 37.5 T60 37.5 L60 62 L4 62 Z" fill="var(--a)" fillOpacity="0.4" />
          <path d="M4 40.5 Q18 45.5 32 40.5 T60 40.5 L60 62 L4 62 Z" fill={`url(#${water})`} />
          <path d="M4 40.5 Q18 45.5 32 40.5 T60 40.5" stroke="#fff" strokeOpacity="0.68" strokeWidth="1.7" />
          <rect x="25" y="46.5" width="14" height="2.6" rx="1.3" fill="var(--w)" fillOpacity="0.88" />
          <rect x="28.5" y="51.5" width="7" height="2.2" rx="1.1" fill="#fff" fillOpacity="0.55" />
        </g>
        <circle cx="32" cy="32" r="26.5" stroke="#fff" strokeOpacity="0.32" strokeWidth="1.8" />
      </svg>
    </span>
  )
}
