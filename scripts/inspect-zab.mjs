// Opens what `zeus build` produced in dist/ and checks that it is a real, complete package. Zero dependencies.
//
// A .zab is a ZIP archive holding manifest.json and one .zpk per device group. A .zpk is a ZIP holding the
// watch part (device.zip) and the phone part (app-side.zip: side service and settings page). This script prints
// the manifest summary and the contents of one .zpk, and fails when a part of the app is missing.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { DEMO_MARK } from './demo.mjs'
import { innerText, isZip, unzip } from './zip.mjs'

/** Every file name inside an archive, with nested archives opened: "device.zip > page/today/index.bin". */
function tree(buffer, prefix, out) {
  for (const entry of unzip(buffer)) {
    const label = prefix + entry.name
    if (entry.name.endsWith('/')) continue
    out.push({ label, size: entry.size })
    if (/\.(zip|zpk)$/.test(entry.name)) {
      const inner = entry.read()
      if (isZip(inner)) tree(inner, label + ' > ', out)
    }
  }
  return out
}

function fail(message) {
  console.error('FAILED: ' + message)
  process.exit(1)
}

// usage: inspect-zab.mjs [directory] [--demo]. Without --demo the package must hold no demo data (the store
// package); with it, every device package must hold it (so this check is known to see it).
const args = process.argv.slice(2)
const wantDemo = args.includes('--demo')
const dist = args.find((arg) => !arg.startsWith('--')) || 'dist'
const packages = readdirSync(dist).filter((name) => name.endsWith('.zab'))
if (packages.length !== 1) fail('expected exactly one .zab in ' + dist + '/, found ' + packages.length)

const path = join(dist, packages[0])
const zab = unzip(readFileSync(path))
console.log(packages[0] + '  ' + statSync(path).size + ' bytes, ' + zab.length + ' entries')
for (const entry of zab) console.log('  ' + String(entry.size).padStart(8) + '  ' + entry.name)

const manifestEntry = zab.find((entry) => entry.name === 'manifest.json')
if (!manifestEntry) fail('the package has no manifest.json')
const manifest = JSON.parse(manifestEntry.read().toString('utf8'))
console.log('\nmanifest.json: ' + (manifest.zpks || []).length + ' device packages')
const shapes = {}
for (const zpk of manifest.zpks || []) {
  for (const platform of zpk.platforms || []) {
    shapes[platform.screenType] = true
    console.log(
      '  ' + zpk.name.slice(0, 8) + '  ' + platform.screenType + ' ' + platform.screenResolution + ' ' + platform.cpuPlatform + '  v' + zpk.version.name,
    )
  }
}
for (const shape of ['round', 'square']) {
  if (!shapes[shape]) fail('the package has no build for ' + shape + ' screens')
}

const zpks = zab.filter((entry) => entry.name.endsWith('.zpk'))
if (zpks.length === 0) fail('the package has no .zpk')

console.log('\nContents of ' + zpks[0].name + ':')
const files = tree(zpks[0].read(), '', [])
for (const file of files) console.log('  ' + String(file.size).padStart(8) + '  ' + file.label)

// Each part of the app must be in every device package.
const required = [
  ['the watch app entry', /(^|> )app\.(js|bin)$/],
  ['the Today page', /page\/today\/index\.(js|bin)$/],
  ['the Orders page', /page\/orders\/index\.(js|bin)$/],
  ['the Order page', /page\/order\/index\.(js|bin)$/],
  ['the Not connected page', /page\/connect\/index\.(js|bin)$/],
  ['the side service', /app-side\.zip > app-side\.js$/],
  ['the settings page', /app-side\.zip > setting\.js$/],
  ['the watch strings', /locale\/en-US\.btxt$/],
  ['the app icon', /icon\.(png|tga)$/],
]
for (const zpk of zpks) {
  const names = tree(zpk.read(), '', []).map((file) => file.label)
  for (const [what, pattern] of required) {
    if (!names.some((name) => pattern.test(name))) fail(zpk.name + ' is missing ' + what)
  }
}
// The demo switch: search every file of every device package, nested archives opened, for the marker that only
// lib/demo.on.js holds.
function holdsMark(buffer) {
  for (const entry of unzip(buffer)) {
    if (entry.name.endsWith('/')) continue
    const data = entry.read()
    if (data.includes(DEMO_MARK)) return true
    if (/\.(zip|zpk)$/.test(entry.name) && isZip(data) && holdsMark(data)) return true
  }
  return false
}
const withDemo = zpks.filter((zpk) => holdsMark(zpk.read()))
console.log('\nDemo data: found in ' + withDemo.length + ' of ' + zpks.length + ' device packages' + (wantDemo ? ' (a demo build)' : ''))
if (!wantDemo && withDemo.length > 0) fail('this package was built with the demo switch on (' + withDemo[0].name + '). Never ship it.')
if (wantDemo && withDemo.length !== zpks.length) fail('a demo build must hold the demo data in every device package')

// The phone bundles are plain JavaScript: check what is inside them.
function inner(zpkBuffer, archive, name) {
  const text = innerText(zpkBuffer, archive, name)
  if (text === null) fail(archive + ' has no ' + name)
  return text
}
const sideCode = inner(zpks[0].read(), 'app-side.zip', 'app-side.js')
const settingCode = inner(zpks[0].read(), 'app-side.zip', 'setting.js')
console.log('\nPhone bundles: app-side.js ' + sideCode.length + ' chars, setting.js ' + settingCode.length + ' chars')
const checks = [
  ['the side service calls the Crossly api', sideCode.includes('https://crossly.net/api')],
  ['the side service sends a Bearer token', sideCode.includes('Bearer ')],
  ['the settings page reads the token key', settingCode.includes('crossly.token')],
  ['the settings page carries its English strings', settingCode.includes('Test connection') && settingCode.includes('Disconnect')],
]
for (const [what, passed] of checks) {
  console.log((passed ? '  ok    ' : '  FAIL  ') + what)
}
if (checks.some((check) => !check[1])) {
  // Help the next reader see how strings are packaged before failing.
  const at = settingCode.indexOf('gettext')
  console.log('setting.js around its first gettext: ' + settingCode.slice(Math.max(0, at - 200), at + 400))
  fail('a phone bundle is not what it should be')
}

console.log('\nOK: ' + zpks.length + ' device packages, each with the watch app, 4 pages, side service and settings page')
