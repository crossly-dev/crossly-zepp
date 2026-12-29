// Drives the real page files (page/*/index.js and page/ui/*) against fakes of the Zepp OS modules.
// This is not the simulator: it proves the pages run without errors, draw the right text for each state, use
// only strings that exist, navigate to registered pages and keep every widget on the screen.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { CACHE_KEYS, METHODS } from '../lib/constants.js'
import { packOrder, toOrder } from '../lib/orders.js'
import { orderRow } from './helpers.js'
import { DEVICES, reset, zepp } from './mocks/state.js'

let loads = 0

/** Imports a page file fresh and returns the object it registered with Page(). */
async function loadPage(name) {
  let registered = null
  globalThis.Page = (options) => {
    registered = options
  }
  await import('../page/' + name + '/index.js?load=' + ++loads)
  assert.ok(registered, 'page/' + name + ' did not call Page()')
  return registered
}

async function open(name, params) {
  const page = await loadPage(name)
  if (page.onInit) page.onInit(params)
  page.build()
  return page
}

async function settle() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
}

const now = () => Math.floor(Date.now() / 1000)
const texts = () => zepp().widgets.filter((w) => w.type === 'TEXT').map((w) => w.options.text)
const buttons = () => zepp().widgets.filter((w) => w.type === 'BUTTON').map((w) => w.options.text)

function click(label) {
  const button = zepp().widgets.find((w) => w.type === 'BUTTON' && w.options.text === label)
  assert.ok(button, 'no button "' + label + '" among ' + JSON.stringify(buttons()))
  button.options.click_func(button)
}

function answer(reply) {
  zepp().request = () => Promise.resolve(reply)
}

function todayReply(extra) {
  return Object.assign({ ok: 1, at: now(), rev: 123450, ship: 3, unread: 5 }, extra)
}

function ordersReply(count, extra) {
  const list = []
  for (let i = 0; i < count; i++) {
    list.push(packOrder(toOrder(orderRow({ id: 'ord_' + i, itemTitle: i === 0 ? 'Vintage denim jacket' : 'Item number ' + i + ' with a long title that needs cutting' }))))
  }
  return Object.assign({ ok: 1, at: now(), o: list }, extra)
}

/** Every widget is on the screen sideways, has a size, and starts at or below the end of the one before it. */
function assertLayout() {
  const { widgets, device } = zepp()
  let bottom = 0
  for (const w of widgets) {
    const o = w.options
    const label = w.type + ' "' + (o.text || '') + '"'
    assert.ok(o.w > 0 && o.h > 0, label + ' has no size')
    assert.ok(o.x >= 0 && o.x + o.w <= device.width, label + ' leaves the screen sideways')
    assert.ok(o.y >= bottom, label + ' overlaps the widget above it')
    if (w.type !== 'FILL_RECT') assert.ok(o.text_size >= 12, label + ' is too small to read')
    bottom = o.y + o.h
  }
  assert.ok(widgets.length > 0, 'nothing was drawn')
}

test('Today: loading, then the three numbers, saved for later', async () => {
  reset()
  let release
  zepp().request = () => new Promise((resolve) => (release = resolve))
  await open('today')
  assert.deepEqual(texts(), ['Today', 'Loading'])
  assert.deepEqual(zepp().requests, [{ data: { method: METHODS.today }, options: { timeout: 30000 } }])
  release(todayReply())
  await settle()
  assert.deepEqual(texts(), [
    'Today',
    'Revenue, last 30 days',
    '$1,234.50',
    'Orders to ship',
    '3',
    'Unread messages',
    '5',
    'Updated just now',
  ])
  assert.deepEqual(buttons(), ['To ship', 'Refresh'])
  assert.equal(JSON.parse(zepp().storage[CACHE_KEYS.today]).d.rev, 123450)
  assertLayout()
})

test('Today: To ship opens the orders page and Refresh asks again', async () => {
  reset()
  answer(todayReply())
  await open('today')
  await settle()
  click('To ship')
  assert.deepEqual(zepp().nav, [{ type: 'push', url: 'page/orders/index' }])
  answer(todayReply({ ship: 9 }))
  click('Refresh')
  assert.equal(zepp().requests.length, 2)
  await settle()
  assert.ok(texts().includes('9'))
})

test('Today: a missing scope shows -- and says why', async () => {
  reset()
  answer(todayReply({ rev: null, f: ['scope'] }))
  await open('today')
  await settle()
  assert.ok(texts().includes('--'))
  assert.ok(texts().includes('Some numbers are hidden: the token is missing a read scope.'))
  assert.ok(texts().includes('3'))
})

test('Today: a rejected token switches to Not connected and clears saved numbers', async () => {
  reset()
  zepp().storage[CACHE_KEYS.today] = JSON.stringify({ v: 1, d: todayReply() })
  answer({ ok: 0, err: 'auth' })
  await open('today')
  await settle()
  assert.deepEqual(zepp().nav, [{ type: 'replace', url: 'page/connect/index' }])
  assert.equal(CACHE_KEYS.today in zepp().storage, false)
})

test('Today: phone out of reach shows the saved numbers with their age', async () => {
  reset()
  zepp().storage[CACHE_KEYS.today] = JSON.stringify({ v: 1, d: todayReply({ at: now() - 300 }) })
  let giveUp
  zepp().request = () => new Promise((resolve, reject) => (giveUp = reject))
  await open('today')
  // Saved numbers are on screen before the phone answers.
  assert.ok(texts().includes('$1,234.50'))
  assert.ok(texts().includes('Updating'))
  giveUp(new Error('timeout'))
  await settle()
  assert.ok(texts().includes('$1,234.50'))
  assert.ok(texts().includes("Can't reach your phone. Showing saved numbers."))
  assert.ok(texts().includes('Updated 5 min ago'))
  assert.deepEqual(buttons(), ['To ship', 'Refresh'])
  assertLayout()
})

test('Today: phone out of reach with nothing saved offers Try again', async () => {
  reset()
  zepp().request = () => Promise.reject(new Error('timeout'))
  await open('today')
  await settle()
  assert.deepEqual(texts(), ['Today', "Can't reach your phone. Keep it nearby with Bluetooth on and the Zepp app running."])
  assert.deepEqual(buttons(), ['Try again'])
  answer(todayReply())
  click('Try again')
  await settle()
  assert.ok(texts().includes('$1,234.50'))
})

test('Today: a request that throws at once is handled like an unreachable phone', async () => {
  reset()
  zepp().request = () => {
    throw new Error('not connected')
  }
  await open('today')
  await settle()
  assert.deepEqual(buttons(), ['Try again'])
})

test('Today: rate limiting and offline messages', async () => {
  reset()
  answer({ ok: 0, err: 'rate', retry: 120 })
  await open('today')
  await settle()
  assert.ok(texts().includes('Crossly is limiting requests. Try again in 2 min.'))

  reset()
  answer({ ok: 0, err: 'offline' })
  await open('today')
  await settle()
  assert.ok(texts().includes("Your phone can't reach Crossly. Check its internet connection."))
})

test('Today: a token change from the phone reloads, and a closed page ignores late answers', async () => {
  reset()
  answer(todayReply())
  const page = await open('today')
  await settle()
  page.onCall({ method: METHODS.changed })
  assert.equal(zepp().requests.length, 2)
  page.onCall({ method: 'something.else' })
  assert.equal(zepp().requests.length, 2)
  await settle()

  reset()
  let release
  zepp().request = () => new Promise((resolve) => (release = resolve))
  const closing = await open('today')
  closing.onDestroy()
  const drawn = zepp().created
  release(todayReply())
  await settle()
  assert.equal(zepp().created, drawn)
  assert.equal(CACHE_KEYS.today in zepp().storage, false)
})

test('Orders: rows with title, price, marketplace and buyer', async () => {
  reset()
  answer(ordersReply(2))
  await open('orders')
  assert.deepEqual(zepp().requests, [{ data: { method: METHODS.orders }, options: { timeout: 50000 } }])
  await settle()
  const drawn = texts()
  assert.equal(drawn[0], 'To ship')
  assert.equal(drawn.filter((text) => text === '$25.00 · eBay · Pat Buyer').length, 2)
  const labels = buttons()
  assert.equal(labels[0], 'Vintage denim jacket')
  assert.ok(labels[1].endsWith('...'))
  assert.ok(labels[1].length <= 20, labels[1])
  assert.equal(labels[2], 'Refresh')
  assertLayout()
})

test('Orders: tapping a row opens that order', async () => {
  reset()
  answer(ordersReply(2))
  await open('orders')
  await settle()
  click('Vintage denim jacket')
  assert.deepEqual(zepp().nav, [{ type: 'push', url: 'page/order/index', params: 'ord_0' }])
})

test('Orders: nothing to ship', async () => {
  reset()
  answer(ordersReply(0))
  await open('orders')
  await settle()
  assert.ok(texts().includes('Nothing to ship right now.'))
  assert.deepEqual(buttons(), ['Refresh'])
})

test('Orders: a row without a title falls back to SKU, then order number', async () => {
  reset()
  answer({
    ok: 1,
    at: now(),
    o: [
      packOrder(toOrder(orderRow({ id: 'a', itemTitle: null }))),
      packOrder(toOrder(orderRow({ id: 'b', itemTitle: null, sku: null, detailsPending: true }))),
    ],
    f: ['scope'],
  })
  await open('orders')
  await settle()
  assert.deepEqual(buttons().slice(0, 2), ['SKU-1', 'Order 12-34567-89012'])
  assert.ok(texts().includes('Price pending · eBay · Pat Buyer'))
})

test('Order: the facts of an order from the loaded list, without a request', async () => {
  reset()
  answer(ordersReply(2))
  await open('orders')
  await settle()
  const before = zepp().requests.length
  zepp().widgets.length = 0
  await open('order', 'ord_0')
  assert.equal(zepp().requests.length, before)
  const drawn = texts()
  assert.equal(drawn[0], 'Vintage denim jacket')
  for (const expected of ['Price', '$25.00', 'Marketplace', 'eBay', 'Buyer', 'Pat Buyer', 'Ship to', 'Austin, TX', 'SKU', 'SKU-1', 'Order number', '12-34567-89012', 'Status', 'Needs to ship', 'Ship by', 'Sold']) {
    assert.ok(drawn.includes(expected), 'missing "' + expected + '" in ' + JSON.stringify(drawn))
  }
  assertLayout()
})

test('Order: an order that is gone says so', async () => {
  reset()
  await open('order', 'ord_404')
  assert.deepEqual(texts(), ['Order', 'This order is no longer in the list.'])
  reset()
  await open('order', undefined)
  assert.deepEqual(texts(), ['Order', 'This order is no longer in the list.'])
})

test('Not connected: shows the steps and waits for the seller', async () => {
  reset()
  await open('connect')
  const drawn = texts()
  assert.equal(drawn[0], 'Not connected')
  assert.equal(drawn.filter((text) => /^[123]\. /.test(text)).length, 3)
  assert.ok(drawn.some((text) => text.includes('Personal Access Tokens')))
  assert.deepEqual(buttons(), ['Check again'])
  // No request by itself: a revoked token must not bounce between pages.
  assert.equal(zepp().requests.length, 0)
  assertLayout()
})

test('Not connected: Check again moves to Today once the token works', async () => {
  reset()
  answer(todayReply())
  await open('connect')
  click('Check again')
  assert.deepEqual(buttons(), ['Checking'])
  await settle()
  assert.deepEqual(zepp().nav, [{ type: 'replace', url: 'page/today/index' }])
  assert.equal(JSON.parse(zepp().storage[CACHE_KEYS.today]).d.ship, 3)
})

test('Not connected: Check again explains a failure and stays', async () => {
  reset()
  answer({ ok: 0, err: 'auth' })
  const page = await open('connect')
  click('Check again')
  await settle()
  assert.ok(texts().includes('Still not connected. Paste a token in the Zepp app first.'))
  assert.deepEqual(zepp().nav, [])
  assert.deepEqual(buttons(), ['Check again'])

  zepp().request = () => Promise.reject(new Error('timeout'))
  page.onCall({ method: METHODS.changed })
  await settle()
  assert.ok(texts().some((text) => text.startsWith("Can't reach your phone.")))
  assert.deepEqual(zepp().nav, [])
})

for (const [name, device] of Object.entries(DEVICES)) {
  test('layout holds on ' + name + ' (' + device.width + ' x ' + device.height + ')', async () => {
    reset(device)
    answer(todayReply({ rev: 987654321, ship: 12345, unread: 6789, f: ['scope'] }))
    await open('today')
    await settle()
    assertLayout()

    reset(device)
    answer(ordersReply(20, { f: ['rate'] }))
    await open('orders')
    await settle()
    assertLayout()
    assert.equal(buttons().length, 21)

    zepp().widgets.length = 0
    await open('order', 'ord_3')
    assertLayout()

    reset(device)
    await open('connect')
    assertLayout()
  })
}

test('layout still works when the watch cannot measure text', async () => {
  reset(DEVICES.square320)
  zepp().measureThrows = true
  answer(todayReply())
  await open('today')
  await settle()
  assertLayout()
  assert.ok(texts().includes('$1,234.50'))
})
