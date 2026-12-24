import { useId } from 'react'
import { play } from '../look/sounds.ts'

interface SwitchProps {
  label: string
  help?: string
  on: boolean
  onChange: (on: boolean) => void
}

export function Switch({ label, help, on, onChange }: SwitchProps) {
  const id = useId()
  const flip = () => {
    onChange(!on)
    play('click')
  }
  return (
    <div className="flex items-center gap-5 py-3">
      <label htmlFor={id} className="flex-1 cursor-pointer text-xl">
        {label}
        {help && <small className="block text-base text-soft">{help}</small>}
      </label>
      <button id={id} type="button" role="switch" aria-label={label} aria-checked={on} className="switch" onClick={flip} />
    </div>
  )
}
