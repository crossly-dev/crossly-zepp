import assert from 'node:assert/strict'
import { test } from 'node:test'

import { KEYS, METHODS } from '../lib/constants.js'
import { createSide } from '../lib/side.js'
import { TOKEN, fail, fakeFetch, memoryStorage, ok } from './helpers.js'

const NOW = 1798480000000

const ROUTES = {
  'analytics/summary': ok({ netSalesCents: 5000 }),
  'orders/counts': ok({ needs_fulfillment: 1 }),
  'inbox/counts': ok({ unread: { total: 2 } }),
  listings: ok({ data: [] }),
  'orders?status=needs_fulfillment&limit=15': ok({ data: [] }),
  'orders?status=label_purchased&limit=15': ok({ data: [] }),
  'orders?status=late_shipment&limit=15': ok({ data: [] }),
}

function side(initial, routes, extra) {
  const storage = memoryStorage(initial)
  const fetchImpl = fakeFetch(routes || ROUTES)
  const notified = []
  const made = createSide(
    Object.assign({ storage, fetchImpl, now: () => NOW, notify: (payload) => notified.push(payload) }, extra),
  )
  return { side: made, storage, fetchImpl, notified }
}

test('without a token every data request answers auth and nothing goes on the network', async () => {
  const { side: s, fetchImpl } = side({})
  assert.deepEqual(await s.handle({ method: METHODS.today }), { ok: 0, err: 'auth' })
  assert.deepEqual(await s.handle({ method: METHODS.orders }), { ok: 0, err: 'auth' })
  assert.deepEqual(await s.handle({ method: METHODS.status }), { ok: 1, connected: 0 })
  assert.equal(fetchImpl.calls.length, 0)
})

test('a stored value that is not a token counts as not connected', async () => {
  const { side: s, fetchImpl } = side({ [KEYS.token]: 'hello there' })
  assert.deepEqual(await s.handle({ method: METHODS.today }), { ok: 0, err: 'auth' })
  assert.equal(fetchImpl.calls.length, 0)
})

test('with a token the watch gets compact replies', async () => {
  const { side: s, fetchImpl } = side({ [KEYS.token]: TOKEN })
  assert.deepEqual(await s.handle({ method: METHODS.status }), { ok: 1, connected: 1 })
  assert.deepEqual(await s.handle({ method: METHODS.today }), { ok: 1, at: 1798480000, rev: 5000, ship: 1, unread: 2 })
  assert.deepEqual(await s.handle({ method: METHODS.orders }), { ok: 1, at: 1798480000, o: [] })
  assert.ok(fetchImpl.calls.every((call) => call.headers.Authorization === 'Bearer ' + TOKEN))
  assert.ok(fetchImpl.calls.every((call) => call.url.startsWith('https://crossly.net/api/v1/')))
})

test('the token is read fresh for every request', async () => {
  const { side: s, storage } = side({})
  assert.equal((await s.handle({ method: METHODS.today })).ok, 0)
  storage.setItem(KEYS.token, '  ' + TOKEN + ' ')
  assert.equal((await s.handle({ method: METHODS.today })).ok, 1)
  storage.removeItem(KEYS.token)
  assert.deepEqual(await s.handle({ method: METHODS.today }), { ok: 0, err: 'auth' })
})

test('a method that is not ours is left alone', () => {
  const { side: s } = side({ [KEYS.token]: TOKEN })
  assert.equal(s.handle({ method: 'http.request' }), null)
  assert.equal(s.handle(null), null)
  assert.equal(s.handle({}), null)
})

test('a 401 from Crossly reaches the watch as auth', async () => {
  const { side: s } = side({ [KEYS.token]: TOKEN }, Object.assign({}, ROUTES, { 'orders/counts': fail(401, 'unauthorized') }))
  assert.deepEqual(await s.handle({ method: METHODS.today }), { ok: 0, err: 'auth' })
})

test('saving a token tells the watch and runs the requested connection test', async () => {
  const { side: s, storage, notified } = side({})
  storage.setItem(KEYS.token, TOKEN)
  storage.setItem(KEYS.testRequest, 'req-1')
  const result = await s.settingsChanged({ key: KEYS.token, newValue: TOKEN, oldValue: undefined })
  assert.deepEqual(notified, [{ method: METHODS.changed }])
  assert.equal(result.status, 'ok')
  const stored = JSON.parse(storage.data[KEYS.testResult])
  assert.deepEqual(stored, {
    req: 'req-1',
    at: 1798480000,
    status: 'ok',
    scopes: { 'analytics:read': 'ok', 'orders:read': 'ok', 'inbox:read': 'ok', 'listings:read': 'ok' },
  })
})

test('the test button writes a result for its own request id', async () => {
  const { side: s, storage, notified } = side(
    { [KEYS.token]: TOKEN, [KEYS.testRequest]: 'req-2' },
    Object.assign({}, ROUTES, { 'inbox/counts': fail(403, 'insufficient_scope') }),
  )
  await s.settingsChanged({ key: KEYS.testRequest, newValue: 'req-2' })
  const stored = JSON.parse(storage.data[KEYS.testResult])
  assert.equal(stored.req, 'req-2')
  assert.equal(stored.status, 'partial')
  assert.equal(stored.scopes['inbox:read'], 'scope')
  assert.deepEqual(notified, [])
})

test('only the newest of two overlapping tests writes its result', async () => {
  const releases = []
  const fetchImpl = () => new Promise((resolve) => releases.push(() => resolve(ok({ data: [], unread: { total: 0 } }))))
  const storage = memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'old' })
  const s = createSide({ storage, fetchImpl, now: () => NOW })
  const first = s.settingsChanged({ key: KEYS.testRequest })
  await new Promise((resolve) => setTimeout(resolve, 5))
  storage.setItem(KEYS.testRequest, 'new')
  const second = s.settingsChanged({ key: KEYS.testRequest })
  await new Promise((resolve) => setTimeout(resolve, 5))
  releases.forEach((release) => release())
  assert.equal(await first, null)
  assert.equal((await second).req, 'new')
  assert.equal(JSON.parse(storage.data[KEYS.testResult]).req, 'new')
})

test('removing the token tells the watch and tests nothing', async () => {
  const { side: s, storage, notified, fetchImpl } = side({})
  assert.equal(await s.settingsChanged({ key: KEYS.token, newValue: undefined, oldValue: TOKEN }), null)
  assert.deepEqual(notified, [{ method: METHODS.changed }])
  assert.equal(fetchImpl.calls.length, 0)
  assert.equal(KEYS.testResult in storage.data, false)
})

test('its own writes and unrelated keys are ignored', async () => {
  const { side: s, notified, fetchImpl } = side({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r' })
  assert.equal(await s.settingsChanged({ key: KEYS.testResult }), null)
  assert.equal(await s.settingsChanged({ key: KEYS.inputError }), null)
  assert.equal(await s.settingsChanged({ key: 'something.else' }), null)
  assert.deepEqual(notified, [])
  assert.equal(fetchImpl.calls.length, 0)
})

test('start() runs a test that was asked for while the side service was not running', async () => {
  const pending = side({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r9' })
  const result = await pending.side.start()
  assert.equal(result.req, 'r9')
  assert.equal(JSON.parse(pending.storage.data[KEYS.testResult]).status, 'ok')

  const answered = side({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r9', [KEYS.testResult]: JSON.stringify({ req: 'r9', status: 'ok' }) })
  assert.equal(await answered.side.start(), null)
  assert.equal(answered.fetchImpl.calls.length, 0)

  const none = side({ [KEYS.token]: TOKEN })
  assert.equal(await none.side.start(), null)
})

test('a watch that is away does not break a settings change', async () => {
  const throwing = side({ [KEYS.token]: TOKEN }, ROUTES, {
    notify: () => {
      throw new Error('not connected')
    },
  })
  assert.equal(await throwing.side.settingsChanged({ key: KEYS.token }), null)
  const rejecting = side({ [KEYS.token]: TOKEN }, ROUTES, { notify: () => Promise.reject(new Error('timeout')) })
  assert.equal(await rejecting.side.settingsChanged({ key: KEYS.token }), null)
})

test('the token never appears in a reply, a stored result or the console', async () => {
  const logged = []
  const original = { log: console.log, error: console.error, warn: console.warn, info: console.info, debug: console.debug }
  for (const name of Object.keys(original)) console[name] = (...args) => logged.push(args.map(String).join(' '))
  let outputs
  try {
    const { side: s, storage } = side({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r1' }, Object.assign({}, ROUTES, { 'inbox/counts': 'throw', listings: fail(500, 'boom') }))
    outputs = [
      await s.handle({ method: METHODS.today }),
      await s.handle({ method: METHODS.orders }),
      await s.handle({ method: METHODS.status }),
      await s.settingsChanged({ key: KEYS.testRequest }),
      storage.data[KEYS.testResult],
    ]
  } finally {
    Object.assign(console, original)
  }
  assert.equal(JSON.stringify(outputs).includes(TOKEN), false)
  assert.equal(JSON.stringify(outputs).includes('crossly_pat_'), false)
  assert.deepEqual(logged, [])
})
