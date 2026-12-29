// Order rows: reading them out of GET /v1/orders, merging the three to-ship lists, and the compact form that
// travels to the watch over Bluetooth.

import { MAX_ORDERS, MAX_TITLE_LENGTH, TO_SHIP_STATUSES } from './constants.js'
import { arr, bool, epochSeconds, int, isObject, num, obj, str } from './parse.js'

/** Dollars (a JSON number) to whole cents, without the 0.1 + 0.2 drift. */
export function dollarsToCents(dollars) {
  if (typeof dollars !== 'number' || !isFinite(dollars)) return null
  return Math.round(dollars * 100)
}

export function clip(text, max) {
  if (typeof text !== 'string') return null
  if (text.length <= max) return text
  return text.slice(0, Math.max(1, max - 3)).replace(/\s+$/, '') + '...'
}

/** One order row of GET /v1/orders, or null when it has no id (nothing to open or key the list by). */
export function toOrder(row) {
  const id = str(row, 'id')
  if (!id) return null
  const address = obj(row, 'buyerAddress')
  const place = [str(address, 'city'), str(address, 'state')].filter((part) => part !== null).join(', ')
  const quantity = int(row, 'quantity')
  return {
    id,
    platform: str(row, 'platform') || '',
    status: str(row, 'status') || '',
    // A trade buyer's business, else the name on the parcel, else the marketplace username.
    buyer: str(obj(row, 'buyerCompany'), 'name') || str(address, 'name') || str(row, 'buyerUsername'),
    shipTo: place !== '' ? place : null,
    // Dollars in the api; null while the sale's details are still pending.
    priceCents: bool(row, 'detailsPending') === true ? null : dollarsToCents(num(row, 'salePrice')),
    quantity: quantity !== null && quantity >= 1 ? quantity : 1,
    // The number the seller and buyer know the order by.
    reference: str(row, 'orderNumber') || str(row, 'platformOrderId'),
    sku: str(row, 'sku'),
    listingId: str(row, 'listingId'),
    // The order row's own copy of the listing title (null when no listing is linked).
    title: str(row, 'itemTitle'),
    currency: null,
    createdAt: epochSeconds(str(row, 'createdAt')),
    shipByAt: epochSeconds(str(row, 'shipByAt')),
  }
}

/** The orders of one `{ data: [...] }` list response. */
export function ordersOf(body) {
  const rows = arr(body, 'data')
  const orders = []
  for (let i = 0; i < rows.length; i++) {
    const order = toOrder(rows[i])
    if (order) orders.push(order)
  }
  return orders
}

/** Several status lists as one: no duplicate ids, newest first, at most `max` rows. */
export function mergeOrders(lists, max) {
  const limit = typeof max === 'number' ? max : MAX_ORDERS
  const seen = {}
  const merged = []
  for (let i = 0; i < lists.length; i++) {
    const list = lists[i] || []
    for (let j = 0; j < list.length; j++) {
      const order = list[j]
      if (!order || seen[order.id]) continue
      seen[order.id] = true
      merged.push(order)
    }
  }
  merged.sort((a, b) => {
    const left = a.createdAt === null ? -1 : a.createdAt
    const right = b.createdAt === null ? -1 : b.createdAt
    if (right !== left) return right - left
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return merged.slice(0, limit)
}

/** Orders waiting on the seller, out of `{ all, <status>: count, ... }`; null when the body has none of them. */
export function countToShip(counts) {
  if (!isObject(counts)) return null
  let total = 0
  let found = false
  for (let i = 0; i < TO_SHIP_STATUSES.length; i++) {
    const value = int(counts, TO_SHIP_STATUSES[i])
    if (value !== null) {
      found = true
      total += Math.max(0, value)
    }
  }
  // A body with other statuses but none of ours means zero to ship, not unknown.
  if (!found) return Object.keys(counts).length > 0 ? 0 : null
  return total
}

// Compact wire form. Short keys keep the Bluetooth message small; absent keys mean null.
//   i id, t title, k sku, r reference, p price in cents, c currency, m marketplace, b buyer, a ship to,
//   q quantity (only when above 1), s status index into TO_SHIP_STATUSES (or the status text), d created (epoch s),
//   e ship by (epoch s)

export function packOrder(order) {
  const packed = { i: order.id }
  const title = clip(order.title, MAX_TITLE_LENGTH)
  if (title) packed.t = title
  if (order.sku) packed.k = clip(order.sku, 32)
  if (order.reference) packed.r = clip(order.reference, 32)
  if (typeof order.priceCents === 'number') packed.p = order.priceCents
  if (order.currency && order.currency !== 'USD') packed.c = order.currency
  if (order.platform) packed.m = order.platform
  if (order.buyer) packed.b = clip(order.buyer, 40)
  if (order.shipTo) packed.a = clip(order.shipTo, 48)
  if (order.quantity > 1) packed.q = order.quantity
  const statusIndex = TO_SHIP_STATUSES.indexOf(order.status)
  packed.s = statusIndex !== -1 ? statusIndex : order.status
  if (typeof order.createdAt === 'number') packed.d = order.createdAt
  if (typeof order.shipByAt === 'number') packed.e = order.shipByAt
  return packed
}

export function unpackOrder(packed) {
  if (!isObject(packed) || typeof packed.i !== 'string') return null
  const status = typeof packed.s === 'number' ? TO_SHIP_STATUSES[packed.s] || '' : str(packed, 's') || ''
  return {
    id: packed.i,
    title: str(packed, 't'),
    sku: str(packed, 'k'),
    reference: str(packed, 'r'),
    priceCents: num(packed, 'p'),
    currency: str(packed, 'c') || 'USD',
    platform: str(packed, 'm') || '',
    buyer: str(packed, 'b'),
    shipTo: str(packed, 'a'),
    quantity: int(packed, 'q') || 1,
    status,
    createdAt: num(packed, 'd'),
    shipByAt: num(packed, 'e'),
  }
}

export function unpackOrders(list) {
  if (!Array.isArray(list)) return []
  const orders = []
  for (let i = 0; i < list.length; i++) {
    const order = unpackOrder(list[i])
    if (order) orders.push(order)
  }
  return orders
}
