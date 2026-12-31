// The demo switch (scripts/demo.mjs): off in the repository, and what a demo build shows when it is on.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { METHODS } from '../lib/constants.js'
import { DEMO, demoReply } from '../lib/demo.js'
import * as on from '../lib/demo.on.js'
import { orderMeta, orderName } from '../lib/format.js'
import { unpackOrders } from '../lib/orders.js'
import { MODE, resolveView } from '../lib/view.js'
import { DEMO_MARK, OFF, ON, status } from '../scripts/demo.mjs'
import { ROOT } from './helpers.js'

const NOW = 1798480000
// Names a store listing must not show: other companies' products.
const BRANDS = /nike|adidas|levi|pyrex|creuset|patagonia|herman miller|aeron|kitchenaid|apple|samsung|sony|lego|oasis/i

test('the repository holds the switch in its shipping position: off, with no sample data', () => {
  const text = readFileSync(join(ROOT, 'lib', 'demo.js'), 'utf8').replace(/\r\n/g, '\n')
  assert.equal(text, OFF)
  assert.equal(status(), 'off')
  assert.equal(DEMO, false)
  assert.equal(demoReply(METHODS.today, NOW), null)
  assert.equal(demoReply(METHODS.orders, NOW), null)
  assert.ok(!text.includes(DEMO_MARK))
})

test('the on position only re-exports the sample data file, and that file carries the marker', () => {
  assert.ok(ON.includes("from './demo.on.js'"))
  assert.equal(on.DEMO, true)
  assert.equal(on.DEMO_MARK, DEMO_MARK)
  assert.ok(readFileSync(join(ROOT, 'lib', 'demo.on.js'), 'utf8').includes("'" + DEMO_MARK + "'"))
})

test('nothing but the switch imports the sample data', () => {
  for (const file of ['page/ui/data-page.js', 'app-side/index.js', 'setting/index.js', 'lib/side.js', 'lib/service.js', 'app.js']) {
    assert.ok(!readFileSync(join(ROOT, file), 'utf8').includes('demo.on'), file)
  }
  const page = readFileSync(join(ROOT, 'page/ui/data-page.js'), 'utf8')
  assert.ok(page.includes("from '../../lib/demo.js'"))
  assert.match(page, /request = DEMO\s+\? later\(demoReply\(/)
  assert.ok(!/Promise\.resolve\(demoReply/.test(page), 'a demo answer in the same task leaves the screen empty')
})

test('the demo Today is a good reply: revenue in cents, orders to ship, unread', () => {
  const reply = on.demoReply(METHODS.today, NOW)
  assert.deepEqual(reply, { ok: 1, at: NOW, rev: 481235, ship: 7, unread: 3 })
  const view = resolveView({ reply, failed: false, cached: null, now: NOW })
  assert.equal(view.mode, MODE.data)
  assert.equal(view.save, true)
})

test('the demo orders read back as orders with plain names and no brand', () => {
  const reply = on.demoReply(METHODS.orders, NOW)
  assert.equal(resolveView({ reply, failed: false, cached: null, now: NOW }).mode, MODE.data)
  const orders = unpackOrders(reply.o)
  assert.equal(orders.length, 4)
  const t = (key) => key
  assert.deepEqual(orders.map((order) => orderName(order, t)), ['Vintage jeans, 32x30', 'Running shoes, size 10', 'Glass mixing bowl set', 'Linen shirt, medium'])
  for (const order of orders) {
    assert.equal(typeof order.priceCents, 'number')
    assert.ok(order.buyer && order.shipTo && order.reference && order.status, order.id)
    assert.equal(typeof orderMeta(order, t), 'string')
  }
  assert.ok(!BRANDS.test(JSON.stringify(reply)))
  assert.ok(!BRANDS.test(JSON.stringify(on.demoReply(METHODS.today, NOW))))
})

test('the sample data answers nothing else', () => {
  assert.equal(on.demoReply(METHODS.status, NOW), null)
  assert.equal(on.demoReply(DEMO_MARK, NOW), null)
})
