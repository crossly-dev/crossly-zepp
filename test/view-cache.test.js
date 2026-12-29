import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createCache } from '../lib/cache.js'
import { CACHE_KEYS } from '../lib/constants.js'
import { estimateTextHeight, metrics } from '../lib/layout.js'
import { MODE, resolveView, retryMinutes } from '../lib/view.js'

function store() {
  const data = {}
  return {
    data,
    get: (key) => (key in data ? data[key] : ''),
    set: (key, value) => {
      data[key] = value
    },
    remove: (key) => {
      delete data[key]
    },
  }
}

const NOW = 1798480000
const FRESH = { ok: 1, at: NOW, rev: 123450, ship: 3, unread: 5 }
const OLD = { ok: 1, at: NOW - 7200, rev: 100000, ship: 1, unread: 0 }

test('cache saves a good reply and loads it back', () => {
  const backing = store()
  const cache = createCache(backing)
  assert.equal(cache.load(CACHE_KEYS.today), null)
  assert.equal(cache.save(CACHE_KEYS.today, FRESH), true)
  assert.deepEqual(cache.load(CACHE_KEYS.today), FRESH)
  assert.equal(typeof backing.data[CACHE_KEYS.today], 'string')
})

test('cache refuses failures and survives corrupt or foreign data', () => {
  const backing = store()
  const cache = createCache(backing)
  assert.equal(cache.save(CACHE_KEYS.today, { ok: 0, err: 'offline' }), false)
  assert.equal(cache.save(CACHE_KEYS.today, null), false)
  assert.equal(cache.save(CACHE_KEYS.today, { ok: 1 }), false)
  backing.data[CACHE_KEYS.today] = '{not json'
  assert.equal(cache.load(CACHE_KEYS.today), null)
  backing.data[CACHE_KEYS.today] = JSON.stringify({ v: 99, d: FRESH })
  assert.equal(cache.load(CACHE_KEYS.today), null)
  backing.data[CACHE_KEYS.today] = JSON.stringify({ v: 1, d: { ok: 1 } })
  assert.equal(cache.load(CACHE_KEYS.today), null)
})

test('cache never throws when storage does', () => {
  const broken = {
    get: () => {
      throw new Error('storage')
    },
    set: () => {
      throw new Error('full')
    },
    remove: () => {
      throw new Error('storage')
    },
  }
  const cache = createCache(broken)
  assert.equal(cache.load(CACHE_KEYS.today), null)
  assert.equal(cache.save(CACHE_KEYS.today, FRESH), false)
  cache.clear()
})

test('cache.clear forgets both screens', () => {
  const backing = store()
  const cache = createCache(backing)
  cache.save(CACHE_KEYS.today, FRESH)
  cache.save(CACHE_KEYS.orders, { ok: 1, at: NOW, o: [] })
  cache.clear()
  assert.deepEqual(backing.data, {})
})

test('before the first answer: cached numbers if any, else loading', () => {
  assert.deepEqual(resolveView({ reply: null, failed: false, cached: null, now: NOW }), { mode: MODE.loading })
  assert.deepEqual(resolveView({ reply: null, failed: false, cached: OLD, now: NOW }), {
    mode: MODE.data,
    data: OLD,
    stale: true,
    age: 7200,
    noteKey: 'stale_updating',
  })
})

test('a good reply is shown fresh and saved', () => {
  assert.deepEqual(resolveView({ reply: FRESH, failed: false, cached: OLD, now: NOW + 4 }), {
    mode: MODE.data,
    data: FRESH,
    stale: false,
    age: 4,
    noteKey: null,
    save: true,
  })
})

test('a partial reply explains what is missing', () => {
  const partial = Object.assign({}, FRESH, { rev: null, f: ['scope'] })
  assert.equal(resolveView({ reply: partial, failed: false, cached: null, now: NOW }).noteKey, 'partial_scope')
  const limited = Object.assign({}, FRESH, { f: ['rate', 'scope'] })
  assert.equal(resolveView({ reply: limited, failed: false, cached: null, now: NOW }).noteKey, 'partial_rate')
})

test('a 401 goes to Not connected and forgets the cache', () => {
  assert.deepEqual(resolveView({ reply: { ok: 0, err: 'auth' }, failed: false, cached: OLD, now: NOW }), {
    mode: MODE.connect,
    forget: true,
  })
})

test('phone unreachable: cached numbers with their age, else an error', () => {
  assert.deepEqual(resolveView({ reply: null, failed: true, cached: OLD, now: NOW }), {
    mode: MODE.data,
    data: OLD,
    stale: true,
    age: 7200,
    noteKey: 'stale_phone',
  })
  assert.deepEqual(resolveView({ reply: null, failed: true, cached: null, now: NOW }), {
    mode: MODE.error,
    messageKey: 'error_phone',
  })
})

test('rate limited, offline, forbidden and server failures', () => {
  assert.deepEqual(resolveView({ reply: { ok: 0, err: 'rate', retry: 120 }, failed: false, cached: null, now: NOW }), {
    mode: MODE.error,
    messageKey: 'error_rate',
    retry: 120,
  })
  const limitedWithCache = resolveView({ reply: { ok: 0, err: 'rate', retry: 120 }, failed: false, cached: OLD, now: NOW })
  assert.equal(limitedWithCache.mode, MODE.data)
  assert.equal(limitedWithCache.noteKey, 'stale_rate')
  assert.equal(limitedWithCache.retry, 120)
  assert.equal(resolveView({ reply: { ok: 0, err: 'offline' }, failed: false, cached: null, now: NOW }).messageKey, 'error_network')
  assert.equal(resolveView({ reply: { ok: 0, err: 'offline' }, failed: false, cached: OLD, now: NOW }).noteKey, 'stale_network')
  assert.equal(resolveView({ reply: { ok: 0, err: 'scope' }, failed: false, cached: null, now: NOW }).messageKey, 'error_forbidden')
  assert.equal(resolveView({ reply: { ok: 0, err: 'server' }, failed: false, cached: null, now: NOW }).messageKey, 'error_server')
  assert.equal(resolveView({ reply: { ok: 0, err: 'who knows' }, failed: false, cached: null, now: NOW }).messageKey, 'error_server')
  assert.equal(resolveView({ reply: { weird: true }, failed: false, cached: null, now: NOW }).messageKey, 'error_server')
})

test('retryMinutes rounds up to whole minutes', () => {
  assert.equal(retryMinutes(1), 1)
  assert.equal(retryMinutes(60), 1)
  assert.equal(retryMinutes(61), 2)
  assert.equal(retryMinutes(undefined), 1)
})

const px480 = (value) => value
const px320 = (value) => Math.ceil((value / 390) * 320)

test('metrics keep content inside a round screen', () => {
  const m = metrics({ width: 480, height: 480, round: true }, px480)
  assert.equal(m.x + m.w + m.x, 480)
  // At the first row, the column's top corners must be inside the circle.
  const radius = 240
  const dx = radius - m.x
  const dy = radius - m.top
  assert.ok(dx * dx + dy * dy <= radius * radius, 'top left corner is outside the circle')
  assert.ok(m.bottom >= 96)
  assert.ok(m.buttonChars >= 12)
})

test('metrics leave room for the status bar on square screens and scale down', () => {
  const big = metrics({ width: 390, height: 450, round: false }, px480)
  assert.equal(big.top, 72)
  assert.equal(big.x + big.w + big.x, 390)
  assert.ok(big.w >= 340)
  const small = metrics({ width: 320, height: 380, round: false }, px320)
  assert.ok(small.top < big.top)
  assert.ok(small.font.value < big.font.value)
  assert.equal(small.x + small.w + small.x, 320)
})

test('estimateTextHeight grows with the text', () => {
  const one = estimateTextHeight('Short', 28, 350)
  const many = estimateTextHeight('x'.repeat(200), 28, 350)
  assert.ok(one >= 28)
  assert.ok(many > one * 5)
  assert.ok(estimateTextHeight('a\nb\nc', 28, 350) > one * 2)
  assert.ok(estimateTextHeight(undefined, 28, 350) >= 28)
})
