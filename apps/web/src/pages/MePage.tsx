import { BLANK, profileOf } from '@lifemaxxxing/core'
import type { ReactNode } from 'react'
import { setLook, useLook } from '../look/look.ts'
import { Download } from '../me/Download.tsx'
import { Times } from '../me/Times.tsx'
import { You } from '../me/You.tsx'
import { Card } from '../parts/Card.tsx'
import { Switch } from '../parts/Switch.tsx'
import { SignOut } from '../planner/SignOut.tsx'
import { useWorld } from '../planner/useWorld.ts'
import { auth } from '../session.ts'
import { ColorPicker } from '../shell/ColorPicker.tsx'
import { PageHead } from '../shell/PageHead.tsx'

const COLUMN = 'grid min-w-0 content-start gap-[1.375rem]'

/**
 * Until the rows are there, the same cards stand here as quiet glass, with nothing in them that can be seen or clicked.
 * So they are exactly as high as later, and nothing below them moves away from under the mouse.
 */
function Held({ isThere, children }: { isThere: boolean; children: ReactNode }) {
  return (
    <div key={String(isThere)} className={`${COLUMN} ${isThere ? '' : 'quiet-cards'}`} inert={!isThere}>
      {children}
    </div>
  )
}

/** Everything about the owner. The look and signing out work at once, the rest as soon as the rows are there. */
export function MePage() {
  const look = useLook()
  const world = useWorld()
  const known = profileOf(world.rows)
  const profile = known ?? BLANK.profiles
  const isThere = known !== undefined
  return (
    <>
      <PageHead title="Me" />
      <div className="cards max-w-[132rem] min-[1100px]:grid-cols-2">
        <div className={COLUMN}>
          <Held isThere={isThere}>
            <You world={world} profile={profile} />
          </Held>
          <Card title="Look and sound">
            <div className="mt-3 mb-2 flex">
              <ColorPicker />
            </div>
            <Switch
              label="Sounds"
              help="Short and soft, when you tick or pour something"
              on={look.sound}
              onChange={(sound) => setLook({ sound })}
            />
            <Switch
              label="Less motion"
              help="Things fade instead of moving"
              on={look.lessMotion}
              onChange={(lessMotion) => setLook({ lessMotion })}
            />
          </Card>
        </div>
        <div className={COLUMN}>
          <Held isThere={isThere}>
            <Times world={world} profile={profile} />
            <Download world={world} />
          </Held>
          {auth && (
            <Card title="Your account">
              <SignOut auth={auth} />
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
