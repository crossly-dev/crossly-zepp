// The demo switch. A demo build draws sample data instead of asking the phone, so the screens can be looked at and
// photographed in the Zepp OS Simulator without a Crossly account. It is for screenshots only: never ship it.
//
//   node scripts/demo.mjs status   prints "off" or "on"
//   node scripts/demo.mjs on       lib/demo.js re-exports lib/demo.on.js (then run `zeus dev` or `zeus build`)
//   node scripts/demo.mjs off      lib/demo.js is the shipping file again
//   node scripts/demo.mjs build    on, `zeus build`, the package moved to dist-demo/, off (also when the build fails)
//
// The switch is one file, lib/demo.js. Its shipping text is OFF below and is what the repository holds (a unit
// test compares them). The sample data lives in lib/demo.on.js, which nothing imports while the switch is off, so
// the store package does not contain it: scripts/inspect-zab.mjs looks for its marker in every built file.

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const switchFile = join(root, 'lib', 'demo.js')

/** A string only a demo build contains. scripts/inspect-zab.mjs searches the built package for it. */
export const DEMO_MARK = 'crossly-demo-build'

export const OFF = `// The demo switch, in its shipping position: off. A demo build (scripts/demo.mjs) replaces this file for the time
// of the build; the repository and every store package hold exactly this text.

export const DEMO = false

/** Sample data, in demo builds only. The store build has none. */
export function demoReply() {
  return null
}
`

export const ON = `// DEMO BUILD. Written by \`node scripts/demo.mjs on\`. Never commit this file in this state and never ship a
// package built from it: run \`node scripts/demo.mjs off\`.

export { DEMO, demoReply } from './demo.on.js'
`

export function status() {
  const text = readFileSync(switchFile, 'utf8').replace(/\r\n/g, '\n')
  return text === OFF ? 'off' : text === ON ? 'on' : 'unknown'
}

function set(text) {
  writeFileSync(switchFile, text)
}

function build() {
  const dist = join(root, 'dist')
  const out = join(root, 'dist-demo')
  if (existsSync(dist)) for (const name of readdirSync(dist)) if (name.endsWith('.zab')) rmSync(join(dist, name))
  rmSync(out, { recursive: true, force: true })
  set(ON)
  let code = 1
  try {
    code = spawnSync('zeus', ['build'], { cwd: root, stdio: 'inherit', shell: true }).status ?? 1
  } finally {
    set(OFF)
  }
  if (code !== 0) return code
  const name = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name
  const built = readdirSync(dist).filter((file) => file.endsWith('.zab'))
  if (built.length !== 1) {
    console.error('expected exactly one .zab in dist/ after the demo build, found ' + built.length)
    return 1
  }
  mkdirSync(out, { recursive: true })
  renameSync(join(dist, built[0]), join(out, name + '-DEMO-not-for-the-store.zab'))
  console.log('demo package: dist-demo/' + name + '-DEMO-not-for-the-store.zab (the switch is off again)')
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const command = process.argv[2]
  if (command === 'status') console.log(status())
  else if (command === 'on') set(ON)
  else if (command === 'off') set(OFF)
  else if (command === 'build') process.exit(build())
  else {
    console.error('usage: node scripts/demo.mjs status|on|off|build')
    process.exit(2)
  }
}
