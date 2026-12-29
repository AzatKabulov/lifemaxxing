import { itemLine, type Tables, type TrayPart } from '@lifemaxxxing/core'
import { createElement } from 'react'
import { iconNamed } from '../parts/icons.ts'
import { AnytimeChip, type LineBoxProps } from './DayColumn.tsx'
import { TRAY } from './views.ts'

interface WeekTrayProps extends Pick<LineBoxProps, 'ghost' | 'stop' | 'onOpen'> {
  rows: Tables
  parts: readonly TrayPart[]
  /** Only some areas are shown. */
  isPicked: boolean
  /** Something is held over it, and it would lose its day here. */
  isOver: boolean
}

/** What has no day yet, ready to be dragged into the week: quick tasks, and the steps of projects. */
export function WeekTray({ rows, parts, isPicked, isOver, ...props }: WeekTrayProps) {
  return (
    <section className="card week-tray" aria-label="Without a day" data-over={isOver ? '' : undefined}>
      <h2>Without a day</h2>
      <div className="week-loose">
        {parts.map(({ project, items }) => (
          <div key={project?.id ?? ''} role="group" aria-label={project?.name ?? 'Quick tasks'}>
            <h3>
              {project && createElement(iconNamed(project.icon), { className: 'size-4' })}
              <span>{project?.name ?? 'Quick tasks'}</span>
            </h3>
            {items.map((item) => (
              <AnytimeChip key={item.id} {...props} rows={rows} day={TRAY} line={itemLine(item)} />
            ))}
          </div>
        ))}
        {parts.length === 0 && <p>{isPicked ? 'Nothing in these areas.' : 'Everything has a day. Pull something here to take its day away.'}</p>}
      </div>
    </section>
  )
}
