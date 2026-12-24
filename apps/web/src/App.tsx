import { config } from './config.ts'
import { EmptyPage } from './pages/EmptyPage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotConnectedPage } from './pages/NotConnectedPage.tsx'
import { Background } from './parts/Background.tsx'
import { auth, useSession } from './session.ts'

export function App() {
  return (
    <>
      <Background />
      {config.mode === 'demo' && <EmptyPage />}
      {config.mode === 'not-connected' && <NotConnectedPage />}
      {config.mode === 'live' && auth && <Gate auth={auth} />}
    </>
  )
}

function Gate({ auth: door }: { auth: NonNullable<typeof auth> }) {
  const session = useSession()
  // Checking takes a moment. The glass background is already there, so nothing flashes.
  if (session.state === 'checking') return null
  if (session.state === 'signed-out') return <LoginPage auth={door} />
  return <EmptyPage onSignOut={() => void door.signOut()} />
}
