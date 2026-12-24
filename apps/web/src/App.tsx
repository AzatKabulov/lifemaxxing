import { RouterProvider } from '@tanstack/react-router'
import { LucideProvider } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import { config } from './config.ts'
import { useLessMotion } from './look/look.ts'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotConnectedPage } from './pages/NotConnectedPage.tsx'
import { Background } from './parts/Background.tsx'
import { router } from './router.tsx'
import { auth, useSession } from './session.ts'

export function App() {
  const less = useLessMotion()
  return (
    <MotionConfig reducedMotion={less ? 'always' : 'never'}>
      <LucideProvider strokeWidth={1.8}>
        <Background />
        {config.mode === 'demo' && <RouterProvider router={router} />}
        {config.mode === 'not-connected' && <NotConnectedPage />}
        {config.mode === 'live' && auth && <Gate auth={auth} />}
      </LucideProvider>
    </MotionConfig>
  )
}

function Gate({ auth: door }: { auth: NonNullable<typeof auth> }) {
  const session = useSession()
  // Checking takes a moment. The glass background is already there, so nothing flashes.
  if (session.state === 'checking') return null
  return session.state === 'signed-out' ? <LoginPage auth={door} /> : <RouterProvider router={router} />
}
