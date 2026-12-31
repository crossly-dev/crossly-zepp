// Checks on the project itself: app.json against the files on disk, i18n keys against the code, icon sizes,
// the copy rules, and that no source file can log the token.

import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { APP_VERSION, SCOPES, TO_SHIP_STATUSES } from '../lib/constants.js'
import { ROOT, readPo } from './helpers.js'

const app = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8'))
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

function sourceFiles(dir) {
  const found = []
  for (const name of readdirSync(join(ROOT, dir))) {
    const relative = dir + '/' + name
    if (name === 'vendor') continue // generated (scripts/prepare-zml.mjs), not this project's code
    if (statSync(join(ROOT, relative)).isDirectory()) found.push(...sourceFiles(relative))
    else if (name.endsWith('.js')) found.push(relative)
  }
  return found
}

function read(relative) {
  return readFileSync(join(ROOT, relative), 'utf8')
}

function pngSize(relative) {
  const file = readFileSync(join(ROOT, relative))
  assert.equal(file.toString('latin1', 1, 4), 'PNG', relative + ' is not a PNG')
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20), colorType: file[25] }
}

test('app.json is a v3 config for API level 3.0 with round and square screens', () => {
  assert.equal(app.configVersion, 'v3')
  assert.equal(app.app.appType, 'app')
  assert.equal(app.app.appName, 'Crossly')
  assert.equal(typeof app.app.appId, 'number')
  assert.equal(app.runtime.apiVersion.minVersion, '3.0')
  assert.equal(app.debug, false)
  const target = app.targets.common
  assert.deepEqual(target.platforms.map((platform) => platform.st).sort(), ['r', 's'])
  assert.equal(app.defaultLanguage, 'en-US')
  assert.equal(app.i18n['en-US'].appName, 'Crossly')
})

test('every page, the side service and the settings page in app.json exist', () => {
  const module = app.targets.common.module
  assert.deepEqual(module.page.pages, ['page/today/index', 'page/orders/index', 'page/order/index', 'page/connect/index'])
  for (const page of module.page.pages) assert.ok(existsSync(join(ROOT, page + '.js')), page)
  assert.ok(existsSync(join(ROOT, module['app-side'].path + '.js')))
  assert.ok(existsSync(join(ROOT, module.setting.path + '.js')))
  // The page paths the code navigates to are the ones registered.
  const zos = read('page/ui/zos.js')
  for (const page of module.page.pages) assert.ok(zos.includes("'" + page + "'"), page + ' is not in PAGES')
})

test('only the permissions the app uses are requested', () => {
  assert.deepEqual(app.permissions.slice().sort(), ['data:os.device.info', 'device:os.local_storage'])
})

test('versions agree', () => {
  assert.equal(app.app.version.name, pkg.version)
  assert.equal(APP_VERSION, pkg.version)
  assert.ok(Number.isInteger(app.app.version.code) && app.app.version.code >= 1)
  assert.ok(read('CHANGELOG.md').includes('## [' + pkg.version + ']'), 'CHANGELOG.md has no entry for ' + pkg.version)
})

test('icons exist for each screen type at the sizes Zepp OS asks for', () => {
  for (const platform of app.targets.common.platforms) {
    const size = pngSize('assets/common.' + platform.st + '/' + app.app.icon)
    assert.deepEqual(size, { width: 248, height: 248, colorType: 6 })
  }
  assert.deepEqual(pngSize('store/icon-240.png'), { width: 240, height: 240, colorType: 6 })
})

test('the watch strings cover every key the code uses', () => {
  const entries = readPo('page/i18n/en-US.po')
  const used = new Set()
  const sources = [...sourceFiles('page'), ...sourceFiles('lib')].filter((file) => !file.startsWith('lib/settings-view'))
  const pattern = /'((?:today|orders|order|detail|status|action|loading|updated|age|mon|time|error|stale|partial|connect)(?:_[a-z0-9]+)*)'/g
  for (const file of sources) {
    const text = read(file)
    let match
    while ((match = pattern.exec(text)) !== null) used.add(match[1])
  }
  // Words that match the pattern but are not i18n keys.
  for (const word of ['orders', 'order', 'status', 'error', 'connect', 'loading', 'time', 'stale', 'partial']) {
    if (!(word in entries)) used.delete(word)
  }
  for (const status of TO_SHIP_STATUSES) used.add('status_' + status)
  assert.ok(used.size >= 60, 'found only ' + used.size + ' keys: the pattern is broken')
  const missing = [...used].filter((key) => !(key in entries)).sort()
  assert.deepEqual(missing, [])
  const unused = Object.keys(entries).filter((key) => !used.has(key)).sort()
  assert.deepEqual(unused, [])
})

test('the settings strings cover every key the settings page uses', () => {
  const entries = readPo('setting/i18n/en-US.po')
  const text = read('setting/index.js')
  const used = new Set()
  const pattern = /gettext\(\s*(?:model\.connected \? )?'([a-z0-9_]+)'(?:\s*:\s*'([a-z0-9_]+)')?/g
  let match
  while ((match = pattern.exec(text)) !== null) {
    used.add(match[1])
    if (match[2]) used.add(match[2])
  }
  assert.ok(used.size >= 20, 'found only ' + used.size + ' keys')
  assert.deepEqual([...used].filter((key) => !(key in entries)).sort(), [])
  assert.deepEqual(Object.keys(entries).filter((key) => !used.has(key)).sort(), [])
  // The how-to names every scope the token needs.
  assert.ok(entries.howto_3.includes('{scopes}'))
  assert.equal(SCOPES.length, 4)
})

test('strings are not empty and placeholders are well formed', () => {
  for (const file of ['page/i18n/en-US.po', 'setting/i18n/en-US.po', 'app-side/i18n/en-US.po']) {
    const entries = readPo(file)
    assert.ok(Object.keys(entries).length > 0, file)
    for (const [key, value] of Object.entries(entries)) {
      assert.ok(value.trim().length > 0, file + ' ' + key + ' is empty')
      assert.equal(/\{[^a-z]|\{[a-z]+[^a-z}]/.test(value), false, file + ' ' + key + ' has a broken placeholder')
    }
  }
})

test('product copy uses plain punctuation: no em or en dashes', () => {
  const files = ['README.md', 'TESTING.md', 'STORE.md', 'CHANGELOG.md', 'app.json', 'page/i18n/en-US.po', 'setting/i18n/en-US.po']
  for (const file of files) {
    assert.equal(/[–—]/.test(read(file)), false, file + ' contains an em or en dash')
  }
})

test('pure logic imports no Zepp OS module, and only one watch file does', () => {
  for (const file of sourceFiles('lib')) {
    assert.equal(/from '@zos\/|from '@zeppos\/|from 'i18n'/.test(read(file)), false, file + ' imports a Zepp module')
  }
  const importers = sourceFiles('page').filter((file) => /from '@zos\//.test(read(file)))
  assert.deepEqual(importers, ['page/ui/zos.js'])
})

test('nothing in the app can log: the token cannot end up in a log', () => {
  const files = [...sourceFiles('lib'), ...sourceFiles('page'), ...sourceFiles('app-side'), ...sourceFiles('setting'), 'app.js']
  for (const file of files) {
    assert.equal(/console\.|logger\.|\.log\(|\.debug\(/.test(read(file)), false, file + ' logs something')
  }
})

test('the app only ever talks to crossly.net and only with GET', () => {
  const files = [...sourceFiles('lib'), ...sourceFiles('app-side')]
  for (const file of files) {
    const text = read(file)
    const hosts = text.match(/https?:\/\/[a-z0-9.-]+/g) || []
    for (const host of hosts) assert.ok(/^https:\/\/(crossly\.net|docs\.zepp\.com)$/.test(host), file + ' mentions ' + host)
    assert.equal(/method:\s*'(POST|PUT|PATCH|DELETE)'/i.test(text), false, file + ' sends a write request')
  }
})
