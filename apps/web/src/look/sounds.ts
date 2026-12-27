import { getLook } from './look.ts'

/** Short, soft and quiet. They are made here, so there is nothing to load. */
export type Sound = 'tick' | 'click' | 'pour' | 'done'

type Voice = (audio: BaseAudioContext, out: AudioNode, at: number) => void

function tone(
  audio: BaseAudioContext,
  out: AudioNode,
  { at, from, to = from, length, loud, soft = 0.004 }: { at: number; from: number; to?: number; length: number; loud: number; soft?: number },
) {
  const wave = audio.createOscillator()
  const volume = audio.createGain()
  wave.frequency.setValueAtTime(from, at)
  wave.frequency.exponentialRampToValueAtTime(to, at + length)
  volume.gain.setValueAtTime(0, at)
  volume.gain.linearRampToValueAtTime(loud, at + soft)
  volume.gain.exponentialRampToValueAtTime(0.0001, at + length)
  wave.connect(volume).connect(out)
  wave.start(at)
  wave.stop(at + length)
}

/** The first moment of a touch: a few milliseconds of soft noise. */
function touch(audio: BaseAudioContext, out: AudioNode, { at, length, pitch, loud }: { at: number; length: number; pitch: number; loud: number }) {
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length)
  const source = audio.createBufferSource()
  const band = audio.createBiquadFilter()
  const volume = audio.createGain()
  source.buffer = buffer
  band.type = 'bandpass'
  band.Q.value = 0.7
  band.frequency.value = pitch
  volume.gain.value = loud
  source.connect(band).connect(volume).connect(out)
  source.start(at)
}

export const VOICES: Record<Sound, Voice> = {
  // A fingertip on glass.
  tick(audio, out, at) {
    touch(audio, out, { at, length: 0.014, pitch: 1900, loud: 0.13 })
    tone(audio, out, { at, from: 1180, to: 1120, length: 0.05, loud: 0.06, soft: 0.002 })
  },
  // One step of the sleep dial, like a small wheel.
  click(audio, out, at) {
    tone(audio, out, { at, from: 1900, to: 1300, length: 0.022, loud: 0.07, soft: 0.001 })
  },
  // Water is nothing but bubbles: each is a short tone that gets a little higher, and small ones sound higher.
  // The glass fills up, so they climb. No two glasses sound the same.
  pour(audio, out, at) {
    const bubbles = 14
    for (let i = 0; i < bubbles; i++) {
      const place = (i + Math.random()) / bubbles
      const pitch = 300 * 2.8 ** Math.random() * (1 + place)
      tone(audio, out, {
        at: at + place * 0.75,
        from: pitch,
        to: pitch * (1.15 + Math.random() * 0.35),
        length: 0.08 * (0.6 + Math.random() * 0.9) * (600 / pitch) ** 0.4,
        loud: 0.07 * (0.35 + Math.random() * 0.65) * Math.sin(Math.PI * (0.1 + place * 0.85)) ** 0.5,
        soft: 0.003,
      })
    }
  },
  // Three soft notes going up.
  done(audio, out, at) {
    for (const [wait, pitch] of [[0, 659.3], [0.075, 880], [0.15, 1318.5]] as const) {
      tone(audio, out, { at: at + wait, from: pitch, length: 0.42, loud: 0.075, soft: 0.006 })
      tone(audio, out, { at: at + wait, from: pitch * 2, length: 0.2, loud: 0.014, soft: 0.006 })
    }
  },
}

const SLEEP_AFTER = 4000

let device: { audio: AudioContext; speaker: AudioNode } | null = null
let sleep = 0

function open() {
  try {
    device ??= start()
  } catch {
    // There is no sound here, as in Safari when it is locked down. Every click has to work all the same.
  }
  return device
}

function start() {
  const audio = new AudioContext({ latencyHint: 'interactive' })
  const softer = audio.createBiquadFilter()
  softer.type = 'lowpass'
  softer.frequency.value = 6500
  softer.connect(audio.destination)
  return { audio, speaker: softer }
}

/** The first start takes the laptop about 70 ms. So it happens while nothing moves, and not on the first click. */
export function prepareSound(): () => void {
  const timer = setTimeout(() => {
    if (!getLook().sound) return
    // Safari can't tell when nothing moves.
    if ('requestIdleCallback' in window) requestIdleCallback(open, { timeout: 2000 })
    else open()
  }, 1500)
  return () => clearTimeout(timer)
}

export function play(sound: Sound): void {
  if (!getLook().sound) return
  const opened = open()
  if (!opened) return
  const { audio, speaker } = opened
  // Browsers keep the sound asleep until the first click, and we send it back to sleep when it is quiet:
  // an open sound would keep the whole laptop awake.
  if (audio.state === 'suspended') void audio.resume()
  clearTimeout(sleep)
  sleep = window.setTimeout(() => void audio.suspend(), SLEEP_AFTER)
  VOICES[sound](audio, speaker, audio.currentTime)
}
