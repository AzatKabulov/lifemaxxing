import { profileOf } from '@lifemaxxing/core'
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

/** Everything about the owner. The look and signing out work at once, the rest as soon as the rows are there. */
export function MePage() {
  const look = useLook()
  const world = useWorld()
  const profile = profileOf(world.rows)
  return (
    <>
      <PageHead title="Me">
        <ColorPicker />
      </PageHead>
      <div className="cards max-w-[96rem] min-[1100px]:grid-cols-2">
        <div className={COLUMN}>
          {profile ? <You world={world} profile={profile} /> : <div className="card quiet" />}
          <Card title="Look and sound">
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
          {profile ? <Times world={world} profile={profile} /> : <div className="card quiet" />}
          {profile && <Download world={world} />}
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
