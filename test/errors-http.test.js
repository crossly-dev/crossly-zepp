import assert from 'node:assert/strict'
import { test } from 'node:test'

import { failureKinds, kindForErrorBody, kindForStatus, retryAfterSeconds, retryOf, worstKind } from '../lib/errors.js'
import { buildUrl, createHttp } from '../lib/http.js'
import { TOKEN, fail, fakeFetch, ok } from './helpers.js'

test('kindForStatus maps the statuses the watch can explain', () => {
  assert.equal(kindForStatus(200), null)
  assert.equal(kindForStatus(204), null)
  assert.equal(kindForStatus(401), 'auth')
  assert.equal(kindForStatus(403), 'scope')
  assert.equal(kindForStatus(429), 'rate')
  assert.equal(kindForStatus(500), 'server')
  assert.equal(kindForStatus(404), 'server')
  assert.equal(kindForStatus(0), 'offline')
  assert.equal(kindForStatus(undefined), 'offline')
})

test('kindForErrorBody is the fallback when the phone gives no status', () => {
  assert.equal(kindForErrorBody({ error: { code: 'unauthorized' } }), 'auth')
  assert.equal(kindForErrorBody({ error: { code: 'insufficient_scope' } }), 'scope')
  assert.equal(kindForErrorBody({ error: { code: 'rate_limited' } }), 'rate')
  assert.equal(kindForErrorBody({ error: { code: 'boom' } }), 'server')
  assert.equal(kindForErrorBody({ revenue: 1 }), null)
  assert.equal(kindForErrorBody(null), null)
})

test('retryAfterSeconds reads the header in any case, then the body, then defaults', () => {
  assert.equal(retryAfterSeconds({ 'Retry-After': '30' }, null), 30)
  assert.equal(retryAfterSeconds({ 'retry-after': '2.2' }, null), 3)
  assert.equal(retryAfterSeconds({ get: (name) => (name === 'retry-after' ? '45' : null) }, null), 45)
  assert.equal(retryAfterSeconds({}, { error: { details: { retryAfter: 12 } } }), 12)
  assert.equal(retryAfterSeconds(null, null), 60)
  assert.equal(retryAfterSeconds({ 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' }, null), 60)
  assert.equal(retryAfterSeconds({ 'Retry-After': '999999' }, null), 3600)
})

test('worstKind, failureKinds and retryOf rank mixed failures', () => {
  assert.equal(worstKind(['server', 'scope', 'rate']), 'rate')
  assert.equal(worstKind(['scope', 'auth']), 'auth')
  assert.equal(worstKind(['offline', 'scope']), 'offline')
  assert.equal(worstKind([]), null)
  const results = [{ ok: true }, { ok: false, kind: 'scope' }, { ok: false, kind: 'rate', retry: 90 }, { ok: false, kind: 'scope' }]
  assert.deepEqual(failureKinds(results), ['rate', 'scope'])
  assert.equal(retryOf(results), 90)
  assert.equal(retryOf([{ ok: false, kind: 'server' }]), 60)
})

test('buildUrl joins base, path and query', () => {
  assert.equal(buildUrl('https://crossly.net/api', 'orders/counts'), 'https://crossly.net/api/v1/orders/counts')
  assert.equal(
    buildUrl('https://crossly.net/api/', '/orders', { status: 'late_shipment', limit: 15, skip: null }),
    'https://crossly.net/api/v1/orders?status=late_shipment&limit=15',
  )
  assert.equal(
    buildUrl('https://crossly.net/api', 'analytics/summary', { days: 30, tz: 'America/Chicago' }),
    'https://crossly.net/api/v1/analytics/summary?days=30&tz=America%2FChicago',
  )
})

test('get sends a GET with the bearer token and returns the parsed body', async () => {
  const fetchImpl = fakeFetch({ 'orders/counts': ok({ all: 3 }) })
  const http = createHttp({ fetchImpl, getToken: () => TOKEN })
  const result = await http.get('orders/counts')
  assert.deepEqual(result, { ok: true, data: { all: 3 } })
  assert.equal(fetchImpl.calls.length, 1)
  assert.equal(fetchImpl.calls[0].method, 'GET')
  assert.equal(fetchImpl.calls[0].url, 'https://crossly.net/api/v1/orders/counts')
  assert.equal(fetchImpl.calls[0].headers.Authorization, 'Bearer ' + TOKEN)
  assert.equal(fetchImpl.calls[0].body, undefined)
})

test('get parses a JSON string body, as some phones return it', async () => {
  const http = createHttp({ fetchImpl: fakeFetch({ 'inbox/counts': { status: 200, body: '{"unread":{"total":4}}' } }), getToken: () => TOKEN })
  assert.deepEqual(await http.get('inbox/counts'), { ok: true, data: { unread: { total: 4 } } })
})

test('get reads a standard Response through json()', async () => {
  const fetchImpl = () => Promise.resolve({ status: 200, json: () => Promise.resolve({ all: 1 }) })
  const http = createHttp({ fetchImpl, getToken: () => TOKEN })
  assert.deepEqual(await http.get('orders/counts'), { ok: true, data: { all: 1 } })
})

test('get maps 401, 403, 429 and 5xx', async () => {
  const http = createHttp({
    fetchImpl: fakeFetch({
      a: fail(401, 'unauthorized'),
      b: fail(403, 'insufficient_scope'),
      c: fail(429, 'rate_limited', { 'Retry-After': '120' }),
      d: fail(503, 'unavailable'),
    }),
    getToken: () => TOKEN,
  })
  assert.deepEqual(await http.get('a'), { ok: false, kind: 'auth' })
  assert.deepEqual(await http.get('b'), { ok: false, kind: 'scope' })
  assert.deepEqual(await http.get('c'), { ok: false, kind: 'rate', retry: 120 })
  assert.deepEqual(await http.get('d'), { ok: false, kind: 'server' })
})

test('get reports offline for a network error and for a timeout', async () => {
  const down = createHttp({ fetchImpl: fakeFetch({ a: 'throw' }), getToken: () => TOKEN })
  assert.deepEqual(await down.get('a'), { ok: false, kind: 'offline' })

  const never = createHttp({ fetchImpl: () => new Promise(() => {}), getToken: () => TOKEN, timeoutMs: 10 })
  assert.deepEqual(await never.get('a'), { ok: false, kind: 'offline' })

  const throws = createHttp({
    fetchImpl: () => {
      throw new Error('bad url')
    },
    getToken: () => TOKEN,
  })
  assert.deepEqual(await throws.get('a'), { ok: false, kind: 'offline' })
})

test('get without a token is an auth failure and makes no request', async () => {
  const fetchImpl = fakeFetch({})
  const http = createHttp({ fetchImpl, getToken: () => null })
  assert.deepEqual(await http.get('orders/counts'), { ok: false, kind: 'auth' })
  assert.equal(fetchImpl.calls.length, 0)
})

test('get treats a 200 that is not JSON as a server failure', async () => {
  const http = createHttp({ fetchImpl: fakeFetch({ a: { status: 200, body: '<html>Sign in to Wi-Fi</html>' } }), getToken: () => TOKEN })
  assert.deepEqual(await http.get('a'), { ok: false, kind: 'server' })
})

test('get without a status judges by the error envelope', async () => {
  const http = createHttp({
    fetchImpl: fakeFetch({ a: { body: { error: { code: 'unauthorized', message: 'x' } } }, b: { body: { all: 2 } } }),
    getToken: () => TOKEN,
  })
  assert.deepEqual(await http.get('a'), { ok: false, kind: 'auth' })
  assert.deepEqual(await http.get('b'), { ok: true, data: { all: 2 } })
})

test('get keeps the meaning of an HTTP status when the host rejects instead of resolving', async () => {
  const rejectWith = (error) => createHttp({ fetchImpl: () => Promise.reject(error), getToken: () => TOKEN })
  assert.deepEqual(await rejectWith(Object.assign(new Error('Unauthorized'), { status: 401 })).get('a'), { ok: false, kind: 'auth' })
  assert.deepEqual(await rejectWith({ statusCode: 403 }).get('a'), { ok: false, kind: 'scope' })
  assert.deepEqual(await rejectWith({ response: { status: 429 }, headers: { 'retry-after': '15' } }).get('a'), { ok: false, kind: 'rate', retry: 15 })
  assert.deepEqual(await rejectWith({ status: 502 }).get('a'), { ok: false, kind: 'server' })
  assert.deepEqual(await rejectWith({ status: 'nope' }).get('a'), { ok: false, kind: 'offline' })
  assert.deepEqual(await rejectWith('boom').get('a'), { ok: false, kind: 'offline' })
})
