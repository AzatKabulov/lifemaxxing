import { Logo } from '../parts/Logo.tsx'

export function EmptyPage({ onSignOut }: { onSignOut?: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center p-7">
      <section className="glass w-full max-w-[34rem] p-10 text-center">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <h1 className="text-4xl font-light">
          You&apos;re <b className="font-medium">in</b>
        </h1>
        <p className="mt-4 text-xl text-soft">Your planner is empty for now. The first cards are on their way.</p>
        {onSignOut && (
          <button type="button" className="button mt-8" onClick={onSignOut}>
            Sign out
          </button>
        )}
      </section>
    </main>
  )
}
