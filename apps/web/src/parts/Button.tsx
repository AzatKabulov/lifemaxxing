import type { ComponentProps, KeyboardEvent, ReactNode } from 'react'

/** While Enter is held the browser clicks again and again. With the mouse one press is one click. */
export const onePress = (event: KeyboardEvent) => {
  if (event.repeat && event.key === 'Enter') event.preventDefault()
}

interface ButtonProps extends ComponentProps<'button'> {
  /** strong: the one thing to do next. white: a clear second choice. quiet: only words. */
  kind?: 'plain' | 'strong' | 'white' | 'quiet'
}

export function Button({ kind = 'plain', className = '', type = 'button', onKeyDown, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`button ${kind === 'plain' ? '' : `button-${kind}`} ${className}`}
      onKeyDown={(event) => {
        onePress(event)
        onKeyDown?.(event)
      }}
      {...rest}
    />
  )
}

interface RoundButtonProps extends Omit<ButtonProps, 'children'> {
  /** What a screen reader says, and what shows when the mouse rests on it. */
  label: string
  children: ReactNode
}

export function RoundButton({ label, className = '', ...rest }: RoundButtonProps) {
  return <Button aria-label={label} title={label} className={`button-round ${className}`} {...rest} />
}
