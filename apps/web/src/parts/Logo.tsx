import { useId } from 'react'

/** A day ring that is nearly full, with a small sun in the middle. The same shape is in public/icon.svg. */
export function Logo() {
  const light = useId()
  return (
    <span className="logo">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <linearGradient id={light} x1="14" y1="12" x2="50" y2="54" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="var(--a)" />
        </linearGradient>
        <circle cx="32" cy="32" r="25" fill="none" stroke="#fff" strokeOpacity="0.18" strokeWidth="9" />
        <path d="M32 7A25 25 0 1 1 7 32" fill="none" stroke={`url(#${light})`} strokeWidth="9" strokeLinecap="round" />
        <circle cx="32" cy="32" r="8.5" fill="var(--w)" />
      </svg>
      <span>
        <b>Life</b>maxxing
      </span>
    </span>
  )
}
