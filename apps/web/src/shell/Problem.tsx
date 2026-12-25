import { Component, type ReactNode } from 'react'
import { Button } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'

/** When a page breaks, the rest keeps working, and there is a way forward. */
export class Problem extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  override componentDidCatch(error: unknown) {
    // From here on it is like every other mistake on the page, see planner/open.ts.
    window.reportError(error)
  }

  override render() {
    if (!this.state.broken) return this.props.children
    return (
      <div className="cards cards-narrow">
        <Card title="Something went wrong here">
          <p className="mt-3 text-xl leading-8 text-soft">
            What you saved is safe. Try again, and if it stays like this, open the page once more.
          </p>
          <div className="mt-5 flex gap-3">
            <Button kind="strong" onClick={() => this.setState({ broken: false })}>
              Try again
            </Button>
            <Button onClick={() => window.location.reload()}>Open the page again</Button>
          </div>
        </Card>
      </div>
    )
  }
}
