// Opens what `zeus build` produced in dist/ and checks that it is a real, complete package. Zero dependencies.
//
// A .zab is a ZIP archive holding manifest.json and one .zpk per device group. A .zpk is a ZIP holding the
// watch part (device.zip) and the phone part (app-side.zip: side service and settings page). This script prints
// the manifest summary and the contents of one .zpk, and fails when a part of the app is missing.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'

/** The entries of a ZIP archive held in a buffer: [{ name, size, read() }]. */
function unzip(buffer) {
  let end = -1
  for (let i = buffer.length - 22; i >= 0 && i >= buffer.length - 65557; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end === -1) throw new Error('not a ZIP archive')
  const count = buffer.readUInt16LE(end + 10)
  let offset = buffer.readUInt32LE(end + 16)
  const list = []
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('bad ZIP directory entry')
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const size = buffer.readUInt32LE(offset + 24)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength)
    list.push({
      name,
      size,
      read() {
        const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28)
        const data = buffer.subarray(start, start + compressedSize)
        if (method === 0) return data
        if (method === 8) return inflateRawSync(data)
        throw new Error('unsupported ZIP compression method ' + method + ' for ' + name)
      },
    })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return list
}

function isZip(buffer) {
  return buffer.length > 4 && buffer.readUInt32LE(0) === 0x04034b50
}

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

const dist = 'dist'
const packages = readdirSync(dist).filter((name) => name.endsWith('.zab'))
if (packages.length !== 1) fail('expected exactly one .zab in dist/, found ' + packages.length)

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
// The phone bundles are plain JavaScript: check what is inside them.
function inner(zpkBuffer, archive, name) {
  const outer = unzip(zpkBuffer).find((entry) => entry.name === archive)
  const file = outer ? unzip(outer.read()).find((entry) => entry.name === name) : null
  if (!file) fail(archive + ' has no ' + name)
  return file.read().toString('utf8')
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
