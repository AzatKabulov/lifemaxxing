import { setLook, useLook } from '../look/look.ts'
import { Button } from '../parts/Button.tsx'
import { Card } from '../parts/Card.tsx'
import { Switch } from '../parts/Switch.tsx'
import { auth } from '../session.ts'
import { ColorPicker } from '../shell/ColorPicker.tsx'
import { PageHead } from '../shell/PageHead.tsx'

export function MePage() {
  const look = useLook()
  return (
    <>
      <PageHead title="Me">
        <ColorPicker />
      </PageHead>
      <div className="cards cards-narrow">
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
        {auth && (
          <Card title="Your account">
            <Button className="mt-4" onClick={() => void auth?.signOut()}>
              Sign out
            </Button>
          </Card>
        )}
      </div>
    </>
  )
}
