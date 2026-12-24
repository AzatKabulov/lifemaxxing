import { Link } from '@tanstack/react-router'
import { Card } from '../parts/Card.tsx'
import { PageHead } from '../shell/PageHead.tsx'

export function LostPage() {
  return (
    <>
      <PageHead title="Nothing here" />
      <div className="cards cards-narrow">
        <Card>
          <p className="text-xl leading-8 text-soft">This address doesn&apos;t belong to a page.</p>
          <Link to="/" className="button button-strong mt-5">
            Go to Today
          </Link>
        </Card>
      </div>
    </>
  )
}
