import { exportName, exportOf, type World } from '@lifemaxxxing/core'
import { Download as DownloadIcon } from 'lucide-react'
import { Button } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'

/** A browser needs the file for a moment after the click. (ms) */
const MOMENT = 10_000

/** Gives the browser a file to save. It is made right here, nothing is sent anywhere. */
function save(name: string, content: object) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), MOMENT)
}

export function Download({ world }: { world: World }) {
  return (
    <Card title="Your data">
      <Button className="mt-3" onClick={() => save(exportName(world), exportOf(world))}>
        <DownloadIcon className="size-5" />
        Download my data
      </Button>
      <p className="mt-3 text-base text-soft">Everything you planned and logged, in one file. It is private, so keep it safe.</p>
    </Card>
  )
}
