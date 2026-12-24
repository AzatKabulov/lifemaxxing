/** One still layer behind everything. It is painted once, so moving things in front of it stays cheap. */
export function Background() {
  return <div className="background fixed inset-0 -z-10" aria-hidden="true" />
}
