import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { usePlanner } from './usePlanner.ts'

const LONG = 5000

/**
 * Stands in for a page until its rows are there. That is a blink, except for the very first start on a laptop.
 * `children` is quiet glass in the places where the cards will be.
 */
export function Waiting({ children }: { children: ReactNode }) {
  const { wake } = usePlanner()
  const [tries, setTries] = useState(1)
  const [late, setLate] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setLate(tries), LONG)
    return () => clearTimeout(timer)
  }, [tries])

  if (late !== tries) {
    return (
      <div role="progressbar" aria-label="Loading">
        {children}
      </div>
    )
  }
  return (
    <div className="cards cards-narrow">
      <Card title="Your planner is out of reach">
        <p className="mt-3 text-xl leading-8 text-soft">Check your internet. It keeps trying by itself too.</p>
        <Button
          kind="strong"
          className="mt-5"
          onClick={() => {
            setTries(tries + 1)
            wake()
          }}
        >
          Try again
        </Button>
      </Card>
    </div>
  )
}
