// Proves that no watch-side code is written in syntax newer than ES2018, the level the watch's engine is known to
// read (see scripts/prepare-zml.mjs).
//
// What is parsed, with a strict ES2018 parser (acorn, pinned in package.json):
//   1. every source file the watch bundles are made of: app.js and everything under page/ and lib/ (lib/vendor/
//      included: the lowered ZML base classes), followed along their imports
//   2. so nothing reaches a watch bundle unparsed: an import of a package that is not a Zepp OS system module
//      (`@zos/*`) fails the check
// The store package itself cannot be parsed: `zeus build` compiles the watch code to QuickJS bytecode (.bin). So
// the check also opens the built package when one is there, and requires that the watch part is bytecode made
// from these files (no .js that skipped this check) and that the phone part, which is plain JavaScript and runs
// in the Zepp app, parses as ES2020.
//
//   node scripts/check-device-syntax.mjs [dist]

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parse } from 'acorn'

import { isZip, unzip } from './zip.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const WATCH = 2018
const PHONE = 2020

function fail(message) {
  console.error('FAILED: ' + message)
  process.exit(1)
}

const app = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
const entries = ['app.js', ...app.targets.common.module.page.pages.map((page) => page + '.js')]
const seen = new Map()

function visit(file, from) {
  const path = resolve(file)
  if (seen.has(path)) return
  if (!existsSync(path)) fail(relative(root, path) + ' (imported by ' + from + ') does not exist. Run `node scripts/prepare-zml.mjs` first.')
  const text = readFileSync(path, 'utf8')
  let tree
  try {
    tree = parse(text, { ecmaVersion: WATCH, sourceType: 'module' })
  } catch (error) {
    fail(relative(root, path) + ' is not ES' + WATCH + ': ' + error.message + ' near ' + JSON.stringify(text.slice(Math.max(0, error.pos - 20), error.pos + 30)))
  }
  seen.set(path, text.length)
  for (const node of tree.body) {
    if ((node.type !== 'ImportDeclaration' && node.type !== 'ExportNamedDeclaration' && node.type !== 'ExportAllDeclaration') || !node.source) continue
    const specifier = node.source.value
    if (specifier.startsWith('.')) visit(join(dirname(path), specifier), relative(root, path))
    else if (!specifier.startsWith('@zos/')) fail(relative(root, path) + ' imports the package "' + specifier + '", which this check cannot see. Watch code may import only @zos/* and files of this repository.')
  }
}

for (const entry of entries) visit(join(root, entry), 'app.json')
const vendor = [...seen.keys()].filter((path) => path.includes(join('lib', 'vendor')))
if (vendor.length < 2) fail('the watch code does not import the lowered ZML files in lib/vendor/')
console.log('Watch sources: ' + seen.size + ' files parse as ES' + WATCH + ' (' + entries.length + ' entries; ' + vendor.map((path) => relative(root, path).replace(/\\/g, '/')).join(', ') + ' included)')

const dist = join(root, process.argv[2] || 'dist')
const packages = existsSync(dist) ? readdirSync(dist).filter((name) => name.endsWith('.zab')) : []
if (packages.length === 0) {
  console.log('No built package in ' + relative(root, dist) + '/: sources checked only')
  process.exit(0)
}
let watchFiles = 0
let phoneFiles = 0
for (const zpk of unzip(readFileSync(join(dist, packages[0]))).filter((entry) => entry.name.endsWith('.zpk'))) {
  for (const part of unzip(zpk.read())) {
    const data = part.read()
    if (!isZip(data)) continue
    for (const file of unzip(data)) {
      if (part.name === 'device.zip') {
        if (file.name.endsWith('.js')) fail(zpk.name + ' > device.zip > ' + file.name + ' is JavaScript source that this check did not see')
        if (file.name.endsWith('.bin')) watchFiles++
      } else if (file.name.endsWith('.js')) {
        try {
          parse(file.read().toString('utf8'), { ecmaVersion: PHONE, sourceType: 'script' })
        } catch (error) {
          fail(zpk.name + ' > ' + part.name + ' > ' + file.name + ' is not ES' + PHONE + ': ' + error.message)
        }
        phoneFiles++
      }
    }
  }
}
if (watchFiles === 0) fail('the package holds no compiled watch code')
console.log('Package ' + packages[0] + ': ' + watchFiles + ' compiled watch files (bytecode, from the sources above), no watch-side .js; ' + phoneFiles + ' phone files parse as ES' + PHONE)
console.log('OK')
