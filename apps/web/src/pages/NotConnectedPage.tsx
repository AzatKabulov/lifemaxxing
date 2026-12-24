import { Logo } from '../parts/Logo.tsx'

export function NotConnectedPage() {
  return (
    <main className="grid min-h-dvh place-items-center p-7">
      <section className="glass w-full max-w-[34rem] p-10">
        <Logo />
        <h1 className="mt-8 text-4xl font-light">Not connected yet</h1>
        <p className="mt-4 text-xl text-soft">
          This copy of the site doesn&apos;t know its database. Add the two values from <code>.env.example</code> and
          build it again.
        </p>
      </section>
    </main>
  )
}
