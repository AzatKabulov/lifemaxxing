import { Card } from '../parts/Card.tsx'
import { Chip } from '../parts/Chip.tsx'
import { PageHead } from '../shell/PageHead.tsx'

/** For pages of a later phase: what it will do, and when it comes. */
export function SoonPage({ title, words, phase }: { title: string; words: string; phase: string }) {
  return (
    <>
      <PageHead title={title} />
      <div className="cards cards-narrow">
        <Card title="Not here yet" aside={<Chip>{phase}</Chip>}>
          <p className="mt-3 text-xl leading-8 text-soft">{words}</p>
        </Card>
      </div>
    </>
  )
}
