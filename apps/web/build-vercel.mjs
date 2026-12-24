// The real web address gets the real site. The preview of a pull request gets made-up data and no login,
// so trying out a change never touches a real day.
import { execSync } from 'node:child_process'

const mode = process.env.VERCEL_ENV === 'production' ? 'production' : 'demo'
execSync(`vite build --mode ${mode}`, { stdio: 'inherit' })
