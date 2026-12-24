// The repository is public. This stops the check when a file holds something personal or secret.
// It looks at every file git knows about or would add. Keys are also checked by gitleaks and by GitHub.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const RULES = [
  {
    name: 'an email address',
    find: /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi,
    allow: /@(?:users\.noreply\.github\.com|anthropic\.com|example\.(?:com|org|net))$/i,
  },
  { name: 'the address of a real database', find: /\b[a-z]{20}\.supabase\.(?:co|in)\b/g },
  { name: 'a Supabase key', find: /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}/g },
  { name: 'a login token', find: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { name: 'a Google key', find: /\bAIza[A-Za-z0-9_-]{30,}/g },
  { name: "a folder with someone's user name", find: /(?:[A-Z]:\\+Users\\+|\/(?:Users|home)\/)(?!user\b|runner\b|<)[\w.-]+/gi },
]
const BINARY = /\.(?:png|jpe?g|webp|gif|ico|woff2?|wav|mp3|ogg)$/i
const SKIP = /^pnpm-lock\.yaml$/

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => file && !BINARY.test(file) && !SKIP.test(file))

const problems = []
for (const file of files) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    continue // removed, but not committed yet
  }
  text.split('\n').forEach((line, index) => {
    for (const { name, find, allow } of RULES) {
      for (const [hit] of line.matchAll(find)) {
        if (!allow?.test(hit)) problems.push(`${file}:${index + 1} looks like ${name}`)
      }
    }
  })
}

if (problems.length > 0) {
  console.error(`Nothing personal may go into this repository:\n${problems.join('\n')}`)
  process.exit(1)
}
console.log(`Privacy scan: ${files.length} files, nothing personal found.`)
