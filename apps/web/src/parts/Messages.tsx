import { useEffect, useState } from 'react'
import { Button } from './Button.tsx'
import { hush, useMessage, type Message } from './messages.ts'

const STAYS = 6000
const FADES = 120

function Bubble({ message, leaving }: { message: Message; leaving: boolean }) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held || leaving) return
    const timer = setTimeout(() => hush(message.id), STAYS)
    return () => clearTimeout(timer)
  }, [held, leaving, message.id])

  return (
    <div
      className={`message col-start-1 row-start-1 ${leaving ? 'message-out' : 'message-in'}`}
      data-plain={message.undo ? undefined : ''}
      inert={leaving}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{message.text}</span>
      {message.undo && (
        <Button
          onClick={() => {
            message.undo?.()
            hush(message.id)
          }}
        >
          Undo
        </Button>
      )}
    </div>
  )
}

/** One message at a time, at the bottom and above everything else. It waits while the mouse is on it. */
export function Messages() {
  const message = useMessage()
  const [shown, setShown] = useState<{ now: Message | null; old: Message | null }>({ now: null, old: null })
  if (shown.now !== message) setShown({ now: message, old: shown.now })

  useEffect(() => {
    if (!shown.old) return
    const timer = setTimeout(() => setShown((last) => ({ ...last, old: null })), FADES)
    return () => clearTimeout(timer)
  }, [shown.old])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-8 z-50 grid justify-items-center" role="status">
      {[shown.old, shown.now].map(
        (one) =>
          one && (
            <div key={one.id} className="col-start-1 row-start-1 [&>*]:pointer-events-auto">
              <Bubble message={one} leaving={one === shown.old} />
            </div>
          ),
      )}
    </div>
  )
}
