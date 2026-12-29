import assert from 'node:assert/strict'
import { test } from 'node:test'

import { countToShip, dollarsToCents, mergeOrders, ordersOf, packOrder, toOrder, unpackOrder, unpackOrders } from '../lib/orders.js'
import { mapLimit } from '../lib/pool.js'
import { orderRow } from './helpers.js'

test('dollarsToCents rounds without float drift', () => {
  assert.equal(dollarsToCents(25), 2500)
  assert.equal(dollarsToCents(19.99), 1999)
  assert.equal(dollarsToCents(0.1 + 0.2), 30)
  assert.equal(dollarsToCents(1234.5), 123450)
  assert.equal(dollarsToCents(null), null)
  assert.equal(dollarsToCents(NaN), null)
})

test('toOrder reads one row of GET /v1/orders', () => {
  const order = toOrder(orderRow())
  assert.deepEqual(order, {
    id: 'ord_1',
    platform: 'ebay',
    status: 'needs_fulfillment',
    buyer: 'Pat Buyer',
    shipTo: 'Austin, TX',
    priceCents: 2500,
    quantity: 1,
    reference: '12-34567-89012',
    sku: 'SKU-1',
    listingId: 'lst_1',
    title: 'Vintage denim jacket',
    currency: null,
    createdAt: 1798477200,
    shipByAt: 1798650000,
  })
})

test('toOrder picks the buyer: company, then parcel name, then username', () => {
  assert.equal(toOrder(orderRow({ buyerCompany: { id: 'c1', name: 'Thrift Co' } })).buyer, 'Thrift Co')
  assert.equal(toOrder(orderRow({ buyerAddress: null })).buyer, 'buyer_one')
  assert.equal(toOrder(orderRow({ buyerAddress: null, buyerUsername: null })).buyer, null)
  assert.equal(toOrder(orderRow({ buyerAddress: null })).shipTo, null)
})

test('toOrder hides the price while details are pending and prefers the order number', () => {
  assert.equal(toOrder(orderRow({ detailsPending: true })).priceCents, null)
  assert.equal(toOrder(orderRow({ salePrice: null })).priceCents, null)
  assert.equal(toOrder(orderRow({ orderNumber: 'CR-1001' })).reference, 'CR-1001')
  assert.equal(toOrder(orderRow({ quantity: 0 })).quantity, 1)
  assert.equal(toOrder(orderRow({ quantity: 3 })).quantity, 3)
})

test('toOrder survives junk and drops rows without an id', () => {
  assert.equal(toOrder({}), null)
  assert.equal(toOrder(null), null)
  assert.equal(toOrder('x'), null)
  const sparse = toOrder({ id: 'ord_9' })
  assert.equal(sparse.id, 'ord_9')
  assert.equal(sparse.platform, '')
  assert.equal(sparse.title, null)
  assert.equal(sparse.createdAt, null)
  assert.deepEqual(ordersOf({ data: [orderRow(), null, { nope: 1 }, orderRow({ id: 'ord_2' })] }).map((o) => o.id), ['ord_1', 'ord_2'])
  assert.deepEqual(ordersOf({}), [])
  assert.deepEqual(ordersOf(null), [])
})

test('mergeOrders removes duplicates, sorts newest first and caps the list', () => {
  const a = toOrder(orderRow({ id: 'a', createdAt: '2026-12-01T00:00:00Z' }))
  const b = toOrder(orderRow({ id: 'b', createdAt: '2026-12-03T00:00:00Z', status: 'late_shipment' }))
  const c = toOrder(orderRow({ id: 'c', createdAt: '2026-12-02T00:00:00Z', status: 'label_purchased' }))
  const undated = toOrder(orderRow({ id: 'd', createdAt: null }))
  const merged = mergeOrders([[a, undated], [b, a], [c], undefined])
  assert.deepEqual(merged.map((o) => o.id), ['b', 'c', 'a', 'd'])
  assert.deepEqual(mergeOrders([[a, b, c]], 2).map((o) => o.id), ['b', 'c'])
  assert.deepEqual(mergeOrders([]), [])
})

test('countToShip sums the three to-ship statuses', () => {
  assert.equal(countToShip({ all: 40, needs_fulfillment: 2, label_purchased: 1, late_shipment: 3, shipped: 30 }), 6)
  assert.equal(countToShip({ all: 5, shipped: 5 }), 0)
  assert.equal(countToShip({ needs_fulfillment: '4' }), 4)
  assert.equal(countToShip({}), null)
  assert.equal(countToShip(null), null)
})

test('packOrder keeps only what the screens show, and unpackOrder restores it', () => {
  const order = toOrder(orderRow({ quantity: 2, buyerCompany: { name: 'Thrift Co' } }))
  order.currency = 'EUR'
  const packed = packOrder(order)
  assert.deepEqual(packed, {
    i: 'ord_1',
    t: 'Vintage denim jacket',
    k: 'SKU-1',
    r: '12-34567-89012',
    p: 2500,
    c: 'EUR',
    m: 'ebay',
    b: 'Thrift Co',
    a: 'Austin, TX',
    q: 2,
    s: 0,
    d: 1798477200,
    e: 1798650000,
  })
  assert.equal('listingId' in packed, false)
  const restored = unpackOrder(JSON.parse(JSON.stringify(packed)))
  assert.equal(restored.id, 'ord_1')
  assert.equal(restored.title, 'Vintage denim jacket')
  assert.equal(restored.priceCents, 2500)
  assert.equal(restored.currency, 'EUR')
  assert.equal(restored.status, 'needs_fulfillment')
  assert.equal(restored.quantity, 2)
  assert.equal(restored.shipByAt, 1798650000)
})

test('packOrder leaves out unknown facts and clips long titles', () => {
  const order = toOrder({ id: 'ord_3', status: 'on_hold', itemTitle: 'x'.repeat(200) })
  const packed = packOrder(order)
  assert.equal(packed.t.length, 64)
  assert.equal(packed.t.endsWith('...'), true)
  assert.equal(packed.s, 'on_hold')
  assert.deepEqual(Object.keys(packed).sort(), ['i', 's', 't'])
  const restored = unpackOrder(packed)
  assert.equal(restored.status, 'on_hold')
  assert.equal(restored.currency, 'USD')
  assert.equal(restored.priceCents, null)
  assert.equal(restored.quantity, 1)
})

test('a full list of 20 packed orders stays small', () => {
  const list = []
  for (let i = 0; i < 20; i++) list.push(packOrder(toOrder(orderRow({ id: 'ord_' + i, itemTitle: 'Item number ' + i + ' with a fairly long title here' }))))
  const bytes = JSON.stringify({ ok: 1, at: 1798477200, o: list }).length
  assert.ok(bytes < 6000, 'payload is ' + bytes + ' bytes')
})

test('unpackOrders skips broken entries', () => {
  assert.deepEqual(unpackOrders([{ i: 'a', s: 2 }, null, { t: 'no id' }]).map((o) => o.id + ':' + o.status), ['a:late_shipment'])
  assert.deepEqual(unpackOrders(undefined), [])
})

test('mapLimit never runs more than the limit at once and keeps input order', async () => {
  let running = 0
  let peak = 0
  const results = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
    running++
    peak = Math.max(peak, running)
    await new Promise((resolve) => setTimeout(resolve, 5))
    running--
    return item * 2
  })
  assert.deepEqual(results, [2, 4, 6, 8, 10, 12, 14])
  assert.equal(peak, 3)
})

test('mapLimit stops starting new work after stop() and survives a throwing worker', async () => {
  const started = []
  const results = await mapLimit([1, 2, 3, 4, 5], 1, async (item, index, stop) => {
    started.push(item)
    if (item === 2) stop()
    if (item === 1) throw new Error('boom')
    return item
  })
  assert.deepEqual(started, [1, 2])
  assert.deepEqual(results, [undefined, 2, undefined, undefined, undefined])
  assert.deepEqual(await mapLimit([], 3, async () => 1), [])
})
