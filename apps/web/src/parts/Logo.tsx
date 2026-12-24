import { Digits } from './Digits.tsx'

export function Logo() {
  return (
    <span className="flex items-center gap-3.5 text-[1.5625rem] font-medium">
      <span className="text-accent" aria-hidden="true">
        <Digits value="L" size={0.325} />
      </span>
      Lifemaxxing
    </span>
  )
}
