import { useId, type ComponentProps, type ReactNode } from 'react'

interface FieldProps extends ComponentProps<'input'> {
  label: string
  /** A few words of help under the field. */
  help?: ReactNode
  /** What is wrong, in simple words. */
  problem?: string | null
}

export function Field({ label, help, problem, className = '', id, ...rest }: FieldProps) {
  const own = useId()
  const field = id ?? own
  const words = problem ?? help
  return (
    <div className={className}>
      <label htmlFor={field} className="mb-1.5 block text-lg text-soft">
        {label}
      </label>
      <input id={field} className="field" aria-invalid={Boolean(problem)} aria-describedby={words ? `${field}-words` : undefined} {...rest} />
      {words && (
        <p id={`${field}-words`} className={`mt-1.5 text-base ${problem ? 'text-warm' : 'text-soft'}`}>
          {words}
        </p>
      )}
    </div>
  )
}
