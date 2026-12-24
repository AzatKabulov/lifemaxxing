// pnpm merge <number>: puts a pull request with green checks into main.
//
// GitHub's own merge button would write the account's real email address into this public history.
// Moving main forward to the checked commit keeps the hidden address of the commits themselves.
// The protection of main still decides: without a pull request and green checks it refuses the push.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const GH_ON_WINDOWS = 'C:\\Program Files\\GitHub CLI\\gh.exe'
const gh = existsSync(GH_ON_WINDOWS) ? GH_ON_WINDOWS : 'gh'
const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const stop = (message) => {
  console.error(message)
  process.exit(1)
}

const number = process.argv[2]
if (!/^\d+$/.test(number ?? '')) stop('Which one? Use: pnpm merge 12')

const pr = JSON.parse(run(gh, ['pr', 'view', number, '--json', 'headRefOid,headRefName,state,title']))
if (pr.state !== 'OPEN') stop(`Pull request ${number} is ${pr.state.toLowerCase()}.`)

run('git', ['fetch', '--quiet', '--prune', 'origin'])
const emails = run('git', ['log', `origin/main..${pr.headRefOid}`, '--format=%ae%n%ce']).split('\n')
if (emails.some((email) => email && !email.endsWith('@users.noreply.github.com'))) {
  stop('A commit in this branch shows a real email address. Rewrite it first.')
}
try {
  run('git', ['merge-base', '--is-ancestor', 'origin/main', pr.headRefOid])
} catch {
  stop(`main has moved on. Rebase ${pr.headRefName} onto it, push, and wait for the checks.`)
}

try {
  run('git', ['push', 'origin', `${pr.headRefOid}:refs/heads/main`])
} catch (error) {
  stop(`GitHub refused it:\n${error.stderr}`)
}
run('git', ['fetch', '--quiet', '--prune', 'origin'])
if (run('git', ['ls-remote', '--heads', 'origin', pr.headRefName])) {
  run('git', ['push', '--quiet', 'origin', '--delete', pr.headRefName])
}
console.log(`Merged ${number}: ${pr.title}`)
