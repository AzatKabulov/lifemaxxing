const L = ['10000', '10000', '10000', '10000', '10000', '10000', '11111']

export function Logo() {
  return (
    <span className="flex items-center gap-3.5 text-[1.5625rem] font-medium">
      <svg viewBox="0 0 26 36.4" className="h-[2.275rem] w-[1.625rem] overflow-visible" aria-hidden="true">
        {L.flatMap((row, y) =>
          row.split('').map((dot, x) =>
            dot === '1' ? <circle key={`${x}-${y}`} cx={x * 5.2 + 2.2} cy={y * 5.2 + 2.2} r="2.2" fill="var(--a)" /> : null,
          ),
        )}
      </svg>
      Lifemaxxing
    </span>
  )
}
