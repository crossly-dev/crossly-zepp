import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  UNKNOWN,
  ellipsize,
  fill,
  formatAge,
  formatCount,
  formatDateTime,
  formatMoney,
  groupDigits,
  orderFacts,
  orderMeta,
  orderName,
  platformName,
  statusKey,
  statusLabel,
} from '../lib/format.js'
import { englishT } from './helpers.js'

const t = englishT()

function localSeconds(year, month, day, hour, minute) {
  return Math.floor(new Date(year, month - 1, day, hour, minute, 0).getTime() / 1000)
}

test('groupDigits groups thousands', () => {
  assert.equal(groupDigits(0), '0')
  assert.equal(groupDigits(999), '999')
  assert.equal(groupDigits(1000), '1,000')
  assert.equal(groupDigits(1234567), '1,234,567')
})

test('formatMoney formats cents as currency', () => {
  assert.equal(formatMoney(123450, 'USD'), '$1,234.50')
  assert.equal(formatMoney(5, 'USD'), '$0.05')
  assert.equal(formatMoney(0, null), '$0.00')
  assert.equal(formatMoney(100000000, 'USD'), '$1,000,000.00')
  assert.equal(formatMoney(-2599, 'USD'), '-$25.99')
  assert.equal(formatMoney(1999, 'GBP'), '£19.99')
  assert.equal(formatMoney(1999, 'eur'), '€19.99')
  assert.equal(formatMoney(1999, 'CAD'), 'CA$19.99')
  assert.equal(formatMoney(1200, 'CHF'), 'CHF 12.00')
  assert.equal(formatMoney(150000, 'JPY'), '¥1,500')
  assert.equal(formatMoney(1999, 'not a code'), '$19.99')
})

test('a missing number is shown as --', () => {
  assert.equal(UNKNOWN, '--')
  assert.equal(formatMoney(null, 'USD'), '--')
  assert.equal(formatMoney(undefined), '--')
  assert.equal(formatMoney(NaN, 'USD'), '--')
  assert.equal(formatCount(null), '--')
  assert.equal(formatCount(undefined), '--')
})

test('formatCount groups and never goes negative', () => {
  assert.equal(formatCount(0), '0')
  assert.equal(formatCount(12), '12')
  assert.equal(formatCount(12345), '12,345')
  assert.equal(formatCount(-3), '0')
})

test('platformName knows the marketplaces and reads unknown ids sensibly', () => {
  assert.equal(platformName('ebay'), 'eBay')
  assert.equal(platformName('tiktok_shop'), 'TikTok Shop')
  assert.equal(platformName('poshmark'), 'Poshmark')
  assert.equal(platformName('new_place'), 'New place')
  assert.equal(platformName(''), '')
  assert.equal(platformName(null), '')
})

test('statusKey and statusLabel cover the three to-ship statuses', () => {
  assert.equal(statusKey('needs_fulfillment'), 'status_needs_fulfillment')
  assert.equal(statusLabel('needs_fulfillment', t), 'Needs to ship')
  assert.equal(statusLabel('label_purchased', t), 'Label ready, needs to ship')
  assert.equal(statusLabel('late_shipment', t), 'Late shipment')
  assert.equal(statusKey('shipped'), null)
  assert.equal(statusLabel('on_hold', t), 'On hold')
  assert.equal(statusLabel('', t), '')
})

test('fill replaces named placeholders', () => {
  assert.equal(fill('Order {ref}', { ref: 'A1' }), 'Order A1')
  assert.equal(fill('{n} min ago', { n: 0 }), '0 min ago')
  assert.equal(fill('keep {this}', {}), 'keep {this}')
  assert.equal(fill('plain', null), 'plain')
})

test('formatAge picks the largest sensible unit', () => {
  assert.equal(formatAge(0, t), 'just now')
  assert.equal(formatAge(59, t), 'just now')
  assert.equal(formatAge(60, t), '1 min ago')
  assert.equal(formatAge(3599, t), '59 min ago')
  assert.equal(formatAge(3600, t), '1 h ago')
  assert.equal(formatAge(86399, t), '23 h ago')
  assert.equal(formatAge(86400 * 3 + 5, t), '3 d ago')
  assert.equal(formatAge(-20, t), 'just now')
  assert.equal(formatAge(null, t), '')
})

test('formatDateTime prints local time in 12 hour form', () => {
  assert.equal(formatDateTime(localSeconds(2026, 12, 28, 17, 0), t), 'Dec 28, 5:00 PM')
  assert.equal(formatDateTime(localSeconds(2026, 1, 5, 0, 7), t), 'Jan 5, 12:07 AM')
  assert.equal(formatDateTime(localSeconds(2026, 6, 30, 12, 30), t), 'Jun 30, 12:30 PM')
  assert.equal(formatDateTime(localSeconds(2026, 3, 9, 9, 59), t), 'Mar 9, 9:59 AM')
  assert.equal(formatDateTime(null, t), '')
  assert.equal(formatDateTime(NaN, t), '')
})

test('ellipsize fits a title on one line', () => {
  assert.equal(ellipsize('Short', 20), 'Short')
  assert.equal(ellipsize('Vintage denim jacket size large', 20), 'Vintage denim jac...')
  assert.equal(ellipsize('Vintage denim jacket size large', 20).length, 20)
  assert.equal(ellipsize(null, 20), '')
})

const ORDER = {
  id: 'ord_1',
  title: 'Vintage denim jacket',
  sku: 'SKU-1',
  reference: '12-345',
  priceCents: 2500,
  currency: 'USD',
  platform: 'ebay',
  buyer: 'Pat Buyer',
  shipTo: 'Austin, TX',
  quantity: 1,
  status: 'late_shipment',
  createdAt: localSeconds(2026, 12, 28, 17, 0),
  shipByAt: localSeconds(2026, 12, 30, 9, 5),
}

test('orderName falls back from title to SKU to order number', () => {
  assert.equal(orderName(ORDER, t), 'Vintage denim jacket')
  assert.equal(orderName(Object.assign({}, ORDER, { title: null }), t), 'SKU-1')
  assert.equal(orderName(Object.assign({}, ORDER, { title: null, sku: null }), t), 'Order 12-345')
  assert.equal(orderName(Object.assign({}, ORDER, { title: null, sku: null, reference: null }), t), 'Order')
})

test('orderMeta is price, marketplace and buyer', () => {
  assert.equal(orderMeta(ORDER, t), '$25.00 · eBay · Pat Buyer')
  assert.equal(orderMeta(Object.assign({}, ORDER, { priceCents: null, buyer: null }), t), 'Price pending · eBay')
  assert.equal(orderMeta({ priceCents: 100, currency: 'USD', platform: '', buyer: null }, t), '$1.00')
})

test('orderFacts lists the detail rows and leaves out what is unknown', () => {
  assert.deepEqual(orderFacts(ORDER, t), [
    { label: 'Price', value: '$25.00' },
    { label: 'Marketplace', value: 'eBay' },
    { label: 'Buyer', value: 'Pat Buyer' },
    { label: 'Ship to', value: 'Austin, TX' },
    { label: 'SKU', value: 'SKU-1' },
    { label: 'Order number', value: '12-345' },
    { label: 'Status', value: 'Late shipment' },
    { label: 'Ship by', value: 'Dec 30, 9:05 AM' },
    { label: 'Sold', value: 'Dec 28, 5:00 PM' },
  ])
  const sparse = orderFacts({ id: 'x', title: null, sku: 'S', reference: null, priceCents: null, currency: 'USD', platform: 'mercari', buyer: null, shipTo: null, quantity: 3, status: 'needs_fulfillment', createdAt: null, shipByAt: null }, t)
  assert.deepEqual(sparse, [
    { label: 'Price', value: 'Price pending' },
    { label: 'Marketplace', value: 'Mercari' },
    { label: 'Quantity', value: '3' },
    { label: 'Status', value: 'Needs to ship' },
  ])
})
