// Parses every JavaScript file with `node --check`. Catches a syntax error in files the unit tests cannot import
// (pages, the side service entry and the settings page need the Zepp OS runtime).

import { spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SKIP = ['node_modules', 'dist', 'dist-demo', '.git']

function files(dir) {
  const found = []
  for (const name of readdirSync(dir)) {
    if (SKIP.includes(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) found.push(...files(path))
    else if (name.endsWith('.js') || name.endsWith('.mjs')) found.push(path)
  }
  return found
}

let failed = 0
const all = files(root)
for (const file of all) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  if (result.status !== 0) {
    failed++
    process.stderr.write(result.stderr)
  }
}
console.log(all.length + ' files checked, ' + failed + ' with syntax errors')
process.exit(failed === 0 ? 0 : 1)
