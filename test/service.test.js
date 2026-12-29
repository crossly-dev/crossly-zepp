import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createHttp } from '../lib/http.js'
import { createService, revenueCents, unreadCount } from '../lib/service.js'
import { unpackOrders } from '../lib/orders.js'
import { TOKEN, fail, fakeFetch, ok, orderRow } from './helpers.js'

const NOW = 1798480000000

function service(routes, extra) {
  const fetchImpl = fakeFetch(routes)
  const http = createHttp({ fetchImpl, getToken: () => TOKEN })
  const made = createService(Object.assign({ http, now: () => NOW }, extra))
  return { service: made, fetchImpl }
}

const TODAY_OK = {
  'analytics/summary': ok({ days: 30, revenue: 1234.5, netSalesCents: 123450, unitsSold: 40 }),
  'orders/counts': ok({ all: 50, needs_fulfillment: 2, label_purchased: 1, late_shipment: 0, shipped: 47 }),
  'inbox/counts': ok({ unread: { conversations: 3, offers: 2, total: 5 }, needsReply: { total: 1 } }),
}

test('revenueCents prefers netSalesCents and falls back to dollars', () => {
  assert.equal(revenueCents({ netSalesCents: 123450, revenue: 1 }), 123450)
  assert.equal(revenueCents({ revenue: 19.99 }), 1999)
  assert.equal(revenueCents({}), null)
})

test('unreadCount uses the total, else the two parts', () => {
  assert.equal(unreadCount({ unread: { total: 5 } }), 5)
  assert.equal(unreadCount({ unread: { conversations: 3, offers: 2 } }), 5)
  assert.equal(unreadCount({ unread: {} }), null)
  assert.equal(unreadCount({}), null)
})

test('today returns the three numbers in a compact reply', async () => {
  const { service: s, fetchImpl } = service(TODAY_OK)
  assert.deepEqual(await s.today(), { ok: 1, at: 1798480000, rev: 123450, ship: 3, unread: 5 })
  const urls = fetchImpl.calls.map((call) => call.url).sort()
  assert.deepEqual(urls, [
    'https://crossly.net/api/v1/analytics/summary?days=30',
    'https://crossly.net/api/v1/inbox/counts',
    'https://crossly.net/api/v1/orders/counts',
  ])
})

test('today sends the time zone only when it is a region id', async () => {
  const withZone = service(TODAY_OK, { timeZone: () => 'America/Chicago' })
  await withZone.service.today()
  assert.ok(withZone.fetchImpl.calls.some((call) => call.url.endsWith('analytics/summary?days=30&tz=America%2FChicago')))
  const fixedOffset = service(TODAY_OK, { timeZone: () => 'GMT+02:00' })
  await fixedOffset.service.today()
  assert.ok(fixedOffset.fetchImpl.calls.some((call) => call.url.endsWith('analytics/summary?days=30')))
})

test('today degrades when a scope is missing: that number is null and the reply is flagged', async () => {
  const { service: s } = service(Object.assign({}, TODAY_OK, { 'analytics/summary': fail(403, 'insufficient_scope') }))
  assert.deepEqual(await s.today(), { ok: 1, at: 1798480000, rev: null, ship: 3, unread: 5, f: ['scope'] })
})

test('today reports auth when any call answers 401', async () => {
  const { service: s } = service(Object.assign({}, TODAY_OK, { 'inbox/counts': fail(401, 'unauthorized') }))
  assert.deepEqual(await s.today(), { ok: 0, err: 'auth' })
})

test('today reports the worst failure when nothing loaded', async () => {
  const limited = service({
    'analytics/summary': fail(429, 'rate_limited', { 'Retry-After': '90' }),
    'orders/counts': fail(429, 'rate_limited', { 'Retry-After': '30' }),
    'inbox/counts': fail(500, 'boom'),
  })
  assert.deepEqual(await limited.service.today(), { ok: 0, err: 'rate', retry: 90 })

  const offline = service({ 'analytics/summary': 'throw', 'orders/counts': 'throw', 'inbox/counts': 'throw' })
  assert.deepEqual(await offline.service.today(), { ok: 0, err: 'offline' })

  const forbidden = service({
    'analytics/summary': fail(403, 'insufficient_scope'),
    'orders/counts': fail(403, 'insufficient_scope'),
    'inbox/counts': fail(403, 'insufficient_scope'),
  })
  assert.deepEqual(await forbidden.service.today(), { ok: 0, err: 'scope' })
})

const ORDER_ROUTES = {
  'orders?status=needs_fulfillment&limit=15': ok({
    data: [
      orderRow({ id: 'a', listingId: 'l1', createdAt: '2026-12-01T00:00:00Z', itemTitle: null }),
      orderRow({ id: 'b', listingId: 'l2', createdAt: '2026-12-05T00:00:00Z' }),
    ],
    pagination: { page: 1, limit: 15 },
  }),
  'orders?status=label_purchased&limit=15': ok({
    data: [orderRow({ id: 'c', listingId: 'l1', status: 'label_purchased', createdAt: '2026-12-03T00:00:00Z' })],
  }),
  'orders?status=late_shipment&limit=15': ok({
    data: [orderRow({ id: 'a', listingId: 'l1', status: 'late_shipment', createdAt: '2026-12-01T00:00:00Z' })],
  }),
  'listings/l1': ok({ id: 'l1', title: 'Listing one title', currency: 'USD' }),
  'listings/l2': ok({ id: 'l2', title: 'Listing two title', currency: 'GBP' }),
}

test('orders merges the three statuses, newest first, and fills titles from listings', async () => {
  const { service: s, fetchImpl } = service(ORDER_ROUTES)
  const reply = await s.orders()
  assert.equal(reply.ok, 1)
  assert.equal(reply.at, 1798480000)
  assert.equal(reply.f, undefined)
  const orders = unpackOrders(reply.o)
  assert.deepEqual(orders.map((o) => o.id), ['b', 'c', 'a'])
  assert.deepEqual(orders.map((o) => o.title), ['Listing two title', 'Listing one title', 'Listing one title'])
  assert.deepEqual(orders.map((o) => o.currency), ['GBP', 'USD', 'USD'])
  assert.equal(orders[1].status, 'label_purchased')
  // One lookup per distinct listing, not per order.
  assert.equal(fetchImpl.calls.filter((call) => call.url.includes('/listings/')).length, 2)
})

test('orders reuses listing lookups on the next refresh and forgets them on reset', async () => {
  const { service: s, fetchImpl } = service(ORDER_ROUTES)
  const lookups = () => fetchImpl.calls.filter((call) => call.url.includes('/listings/')).length
  await s.orders()
  await s.orders()
  assert.equal(lookups(), 2)
  s.reset()
  await s.orders()
  assert.equal(lookups(), 4)
})

test('orders without listings:read keeps the order row title or falls back to SKU, and is flagged', async () => {
  const routes = Object.assign({}, ORDER_ROUTES, { 'listings/l1': fail(403, 'insufficient_scope'), 'listings/l2': fail(403, 'insufficient_scope') })
  const { service: s, fetchImpl } = service(routes)
  const reply = await s.orders()
  assert.equal(reply.ok, 1)
  assert.deepEqual(reply.f, ['scope'])
  const orders = unpackOrders(reply.o)
  assert.equal(orders[0].title, 'Vintage denim jacket')
  assert.equal(orders[2].title, null)
  assert.equal(orders[2].sku, 'SKU-1')
  // After the first 403 no further listing is asked for (the limit of 3 may already have started both).
  assert.ok(fetchImpl.calls.filter((call) => call.url.includes('/listings/')).length <= 2)
})

test('orders with one status failing still shows the rest', async () => {
  const routes = Object.assign({}, ORDER_ROUTES, { 'orders?status=late_shipment&limit=15': fail(500, 'boom') })
  const { service: s } = service(routes)
  const reply = await s.orders()
  assert.equal(reply.ok, 1)
  assert.deepEqual(reply.f, ['server'])
  assert.equal(reply.o.length, 3)
})

test('orders maps 401 anywhere to auth, including on a listing lookup', async () => {
  const list401 = service(Object.assign({}, ORDER_ROUTES, { 'orders?status=label_purchased&limit=15': fail(401, 'unauthorized') }))
  assert.deepEqual(await list401.service.orders(), { ok: 0, err: 'auth' })
  const listing401 = service(Object.assign({}, ORDER_ROUTES, { 'listings/l1': fail(401, 'unauthorized'), 'listings/l2': fail(401, 'unauthorized') }))
  assert.deepEqual(await listing401.service.orders(), { ok: 0, err: 'auth' })
})

test('orders reports rate limiting with the wait, and offline', async () => {
  const limited = service({
    'orders?status=needs_fulfillment&limit=15': fail(429, 'rate_limited', { 'Retry-After': '45' }),
    'orders?status=label_purchased&limit=15': fail(429, 'rate_limited'),
    'orders?status=late_shipment&limit=15': fail(429, 'rate_limited'),
  })
  assert.deepEqual(await limited.service.orders(), { ok: 0, err: 'rate', retry: 60 })
  const offline = service({
    'orders?status=needs_fulfillment&limit=15': 'throw',
    'orders?status=label_purchased&limit=15': 'throw',
    'orders?status=late_shipment&limit=15': 'throw',
  })
  assert.deepEqual(await offline.service.orders(), { ok: 0, err: 'offline' })
})

test('orders with nothing to ship is an empty list, not an error', async () => {
  const { service: s } = service({
    'orders?status=needs_fulfillment&limit=15': ok({ data: [] }),
    'orders?status=label_purchased&limit=15': ok({ data: [] }),
    'orders?status=late_shipment&limit=15': ok({ data: [] }),
  })
  assert.deepEqual(await s.orders(), { ok: 1, at: 1798480000, o: [] })
})

test('orders never looks up more than 3 listings at once and caps the list at 20', async () => {
  const rows = []
  for (let i = 0; i < 15; i++) rows.push(orderRow({ id: 'n' + i, listingId: 'L' + i, createdAt: '2026-12-' + String(i + 1).padStart(2, '0') + 'T00:00:00Z' }))
  const more = []
  for (let i = 0; i < 15; i++) more.push(orderRow({ id: 'm' + i, listingId: 'M' + i, status: 'late_shipment', createdAt: '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00Z' }))
  let running = 0
  let peak = 0
  const fetchImpl = (options) => {
    const path = options.url.replace('https://crossly.net/api/v1/', '')
    if (path.startsWith('orders?status=needs_fulfillment')) return Promise.resolve(ok({ data: rows }))
    if (path.startsWith('orders?status=late_shipment')) return Promise.resolve(ok({ data: more }))
    if (path.startsWith('orders?')) return Promise.resolve(ok({ data: [] }))
    running++
    peak = Math.max(peak, running)
    return new Promise((resolve) =>
      setTimeout(() => {
        running--
        resolve(ok({ title: 'T ' + path, currency: 'USD' }))
      }, 3),
    )
  }
  const s = createService({ http: createHttp({ fetchImpl, getToken: () => TOKEN }), now: () => NOW })
  const reply = await s.orders()
  assert.equal(reply.o.length, 20)
  assert.equal(peak, 3)
  assert.equal(reply.o[0].i, 'n14')
})

test('test() reports each scope for the settings page', async () => {
  const all = service(Object.assign({ listings: ok({ data: [] }) }, TODAY_OK))
  assert.deepEqual(await all.service.test(), {
    status: 'ok',
    scopes: { 'analytics:read': 'ok', 'orders:read': 'ok', 'inbox:read': 'ok', 'listings:read': 'ok' },
  })

  const partial = service(Object.assign({ listings: fail(403, 'insufficient_scope') }, TODAY_OK))
  const partialResult = await partial.service.test()
  assert.equal(partialResult.status, 'partial')
  assert.equal(partialResult.scopes['listings:read'], 'scope')

  const revoked = service({ 'analytics/summary': fail(401), 'orders/counts': fail(401), 'inbox/counts': fail(401), listings: fail(401) })
  assert.equal((await revoked.service.test()).status, 'auth')

  const offline = service({ 'analytics/summary': 'throw', 'orders/counts': 'throw', 'inbox/counts': 'throw', listings: 'throw' })
  assert.equal((await offline.service.test()).status, 'offline')

  const limited = service(Object.assign({}, TODAY_OK, { listings: fail(429, 'rate_limited', { 'Retry-After': '20' }) }))
  assert.deepEqual((await limited.service.test()).retry, 20)
})
