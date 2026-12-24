/** One still layer behind everything. It is painted once, so moving things in front of it stays cheap. */
export function Background() {
  return <div className="background" aria-hidden="true" />
}
