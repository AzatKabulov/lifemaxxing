import { useId } from 'react'

/** An L with a small sun over it. The same shape is in public/icon.svg. */
export function Logo() {
  const light = useId()
  return (
    <span className="logo">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <linearGradient id={light} x1="20" y1="10" x2="50" y2="51" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="var(--a)" />
        </linearGradient>
        <path d="M18 12V38a13 13 0 0 0 13 13H48" fill="none" stroke={`url(#${light})`} strokeWidth="10" strokeLinecap="round" />
        <circle cx="44" cy="19" r="8" fill="var(--w)" />
      </svg>
      <span>
        <b>Life</b>maxxing
      </span>
    </span>
  )
}
