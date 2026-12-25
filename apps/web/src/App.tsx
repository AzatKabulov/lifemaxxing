import { RouterProvider } from '@tanstack/react-router'
import { LucideProvider } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import { config } from './config.ts'
import { useLessMotion } from './look/look.ts'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotConnectedPage } from './pages/NotConnectedPage.tsx'
import { Background } from './parts/Background.tsx'
import { Planner } from './planner/Planner.tsx'
import { router } from './router.tsx'
import { useSession } from './session.ts'

export function App() {
  const less = useLessMotion()
  return (
    <MotionConfig reducedMotion={less ? 'always' : 'never'}>
      <LucideProvider strokeWidth={1.8}>
        <Background />
        {config.mode === 'not-connected' ? <NotConnectedPage /> : <Gate />}
      </LucideProvider>
    </MotionConfig>
  )
}

function Gate() {
  const session = useSession()
  // Checking takes a moment. The glass background is already there, so nothing flashes.
  if (session.state === 'checking') return null
  if (session.state === 'signed-out') return <LoginPage auth={session.auth} />
  return (
    <Planner key={session.userId} userId={session.userId} server={session.server}>
      <RouterProvider router={router} />
    </Planner>
  )
}
