// The watch code must take ZML from lib/vendor/ (lowered to ES2018 by scripts/prepare-zml.mjs), never straight from
// the package: the package's files are newer JavaScript than the watch's engine reads.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { FILES, TARGET } from '../scripts/prepare-zml.mjs'
import { ROOT } from './helpers.js'

const read = (file) => readFileSync(join(ROOT, file), 'utf8')
const PAGES = ["page/connect/index.js","page/order/index.js","page/orders/index.js","page/today/index.js"]

test('the watch entry files import the lowered ZML base classes', () => {
  assert.ok(read('app.js').includes("from './lib/vendor/zml-app.js'"))
  for (const page of PAGES) assert.ok(read(page).includes("from '../../lib/vendor/zml-page.js'"), page)
  const app = JSON.parse(read('app.json'))
  assert.deepEqual(app.targets.common.module.page.pages.map((page) => page + '.js').sort(), PAGES.slice().sort())
})

test('no watch-side file imports the ZML package itself', () => {
  for (const file of ['app.js', 'page/ui/data-page.js', 'page/ui/zos.js', ...PAGES]) {
    assert.ok(!/from '@zeppos\/zml\/base-(app|page)'/.test(read(file)), file)
  }
  // The phone side keeps the package's own file: it runs in the Zepp app, not on the watch.
  assert.ok(read('app-side/index.js').includes("from '@zeppos/zml/base-side'"))
})

test('the lowering targets ES2018, is pinned, runs after install and is checked in both workflows', () => {
  assert.equal(TARGET, 'es2018')
  assert.deepEqual(FILES, ['zml-app.js', 'zml-page.js'])
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.scripts.postinstall, 'node scripts/prepare-zml.mjs')
  for (const name of ['esbuild', 'acorn']) assert.match(pkg.devDependencies[name], /^\d+\.\d+\.\d+$/, name + ' must be pinned exactly')
  assert.match(pkg.dependencies['@zeppos/zml'], /^\d+\.\d+\.\d+$/)
  assert.ok(read('.gitignore').split('\n').includes('lib/vendor/'))
  for (const workflow of ['.github/workflows/ci.yml', '.github/workflows/release.yml']) {
    const text = read(workflow)
    assert.ok(text.includes('node scripts/prepare-zml.mjs --check'), workflow)
    assert.ok(text.includes('node scripts/check-device-syntax.mjs'), workflow)
    assert.ok(text.indexOf('npm install --no-audit --no-fund') < text.indexOf('run: zeus build'), workflow)
  }
})
