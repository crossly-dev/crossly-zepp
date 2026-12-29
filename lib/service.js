// What the side service does for the watch: call the Crossly api, reduce the answers to the few fields a screen
// shows, and say plainly what went wrong. Pure logic over an injected http client (lib/http.js).
//
// Calls (the same ones the Wear OS app makes):
//   GET /v1/analytics/summary?days=30[&tz=]   analytics:read   { netSalesCents, revenue (dollars), ... }
//   GET /v1/orders/counts                     orders:read      { all, <status>: count, ... }
//   GET /v1/inbox/counts                      inbox:read       { unread: { conversations, offers, total }, ... }
//   GET /v1/orders?status=<s>&limit=15        orders:read      { data: [order row], pagination }
//   GET /v1/listings/:id                      listings:read    { title, currency, ... }
//
// Replies to the watch:
//   today   { ok: 1, at, rev, ship, unread, f? }     rev = cents; a null number is shown as "--"
//   orders  { ok: 1, at, o: [packed order], f? }     see lib/orders.js for the packed keys
//   failure { ok: 0, err, retry? }                   err = auth | scope | rate | offline | server
// `f` lists what was partly missing (for example ["scope"]) so the watch can add one line of explanation.

import {
  ERR,
  LISTING_CONCURRENCY,
  LISTING_TTL_MS,
  MAX_ORDERS,
  PER_STATUS_LIMIT,
  REVENUE_DAYS,
  TO_SHIP_STATUSES,
} from './constants.js'
import { failureKinds, retryOf, worstKind } from './errors.js'
import { countToShip, mergeOrders, ordersOf, packOrder } from './orders.js'
import { int, num, obj, str } from './parse.js'
import { mapLimit } from './pool.js'

function failure(results) {
  const kind = worstKind(failureKinds(results)) || ERR.server
  const reply = { ok: 0, err: kind }
  if (kind === ERR.rate) reply.retry = retryOf(results)
  return reply
}

function hasKind(results, kind) {
  for (let i = 0; i < results.length; i++) {
    if (results[i] && results[i].ok === false && results[i].kind === kind) return true
  }
  return false
}

function anyOk(results) {
  for (let i = 0; i < results.length; i++) {
    if (results[i] && results[i].ok === true) return true
  }
  return false
}

/** Net sales of the window in cents: `netSalesCents`, else `revenue` in dollars. */
export function revenueCents(body) {
  const cents = num(body, 'netSalesCents')
  if (cents !== null) return Math.round(cents)
  const dollars = num(body, 'revenue')
  return dollars !== null ? Math.round(dollars * 100) : null
}

/** Unread conversations plus unread offers: the number on the dashboard's inbox badge. */
export function unreadCount(body) {
  const unread = obj(body, 'unread')
  if (!unread) return null
  const total = int(unread, 'total')
  if (total !== null) return Math.max(0, total)
  const conversations = int(unread, 'conversations')
  const offers = int(unread, 'offers')
  if (conversations === null && offers === null) return null
  return Math.max(0, (conversations || 0) + (offers || 0))
}

/**
 * @param {object} deps
 * @param {{ get: (path: string, query?: object) => Promise<object> }} deps.http
 * @param {() => number} [deps.now] milliseconds
 * @param {() => string|null} [deps.timeZone] an IANA zone id such as "America/Chicago", or null
 */
export function createService(deps) {
  const http = deps.http
  const now = deps.now || (() => Date.now())
  const timeZone = deps.timeZone || (() => null)
  /** listing id -> { at, title, currency } */
  let listings = {}

  function nowSeconds() {
    return Math.floor(now() / 1000)
  }

  async function today() {
    const query = { days: REVENUE_DAYS }
    // Day boundaries in the seller's zone, like the dashboard. Only a region id is sent: the api answers 400 to a
    // zone it does not know, and a fixed offset is not one. Without it the api uses UTC.
    const zone = timeZone()
    if (typeof zone === 'string' && zone.indexOf('/') > 0) query.tz = zone

    const results = await Promise.all([
      http.get('analytics/summary', query),
      http.get('orders/counts'),
      http.get('inbox/counts'),
    ])
    if (hasKind(results, ERR.auth)) return { ok: 0, err: ERR.auth }
    if (!anyOk(results)) return failure(results)

    const reply = {
      ok: 1,
      at: nowSeconds(),
      rev: results[0].ok ? revenueCents(results[0].data) : null,
      ship: results[1].ok ? countToShip(results[1].data) : null,
      unread: results[2].ok ? unreadCount(results[2].data) : null,
    }
    const kinds = failureKinds(results)
    if (kinds.length > 0) reply.f = kinds
    return reply
  }

  /** Fills title and currency from each order's listing. Returns the failure kinds met on the way. */
  async function addListingFacts(list) {
    const at = now()
    const ids = []
    for (let i = 0; i < list.length; i++) {
      const id = list[i].listingId
      if (!id || ids.indexOf(id) !== -1) continue
      const known = listings[id]
      if (known && at - known.at < LISTING_TTL_MS) continue
      ids.push(id)
    }

    const kinds = []
    await mapLimit(ids, LISTING_CONCURRENCY, async (id, index, stop) => {
      const result = await http.get('listings/' + encodeURIComponent(id))
      if (result.ok) {
        listings[id] = { at, title: str(result.data, 'title'), currency: str(result.data, 'currency') }
        return
      }
      if (kinds.indexOf(result.kind) === -1) kinds.push(result.kind)
      // A dead token, a missing scope or a rate limit will answer the same for every listing: ask no more.
      if (result.kind === ERR.auth || result.kind === ERR.scope || result.kind === ERR.rate) stop()
    })

    for (let i = 0; i < list.length; i++) {
      const known = list[i].listingId ? listings[list[i].listingId] : null
      if (!known) continue
      if (known.title) list[i].title = known.title
      if (known.currency) list[i].currency = known.currency
    }
    return kinds
  }

  async function orders() {
    const results = await Promise.all(
      TO_SHIP_STATUSES.map((status) => http.get('orders', { status, limit: PER_STATUS_LIMIT })),
    )
    if (hasKind(results, ERR.auth)) return { ok: 0, err: ERR.auth }
    if (!anyOk(results)) return failure(results)

    const list = mergeOrders(
      results.map((result) => (result.ok ? ordersOf(result.data) : [])),
      MAX_ORDERS,
    )
    const kinds = failureKinds(results)
    const listingKinds = await addListingFacts(list)
    if (listingKinds.indexOf(ERR.auth) !== -1) return { ok: 0, err: ERR.auth }
    for (let i = 0; i < listingKinds.length; i++) {
      if (kinds.indexOf(listingKinds[i]) === -1) kinds.push(listingKinds[i])
    }

    const reply = { ok: 1, at: nowSeconds(), o: list.map(packOrder) }
    if (kinds.length > 0) reply.f = kinds
    return reply
  }

  /**
   * One cheap call per scope, for the settings page's "Test connection".
   * @returns {Promise<{ status: string, scopes: object, retry?: number }>} status = ok | partial | auth | rate | offline | server
   */
  async function test() {
    const names = ['analytics:read', 'orders:read', 'inbox:read', 'listings:read']
    const results = await Promise.all([
      http.get('analytics/summary', { days: REVENUE_DAYS }),
      http.get('orders/counts'),
      http.get('inbox/counts'),
      http.get('listings', { limit: 1 }),
    ])
    const scopes = {}
    for (let i = 0; i < names.length; i++) scopes[names[i]] = results[i].ok ? 'ok' : results[i].kind

    if (hasKind(results, ERR.auth)) return { status: ERR.auth, scopes }
    const kinds = failureKinds(results)
    if (kinds.length === 0) return { status: 'ok', scopes }
    if (anyOk(results) && kinds.length === 1 && kinds[0] === ERR.scope) return { status: 'partial', scopes }
    const reply = { status: worstKind(kinds), scopes }
    if (reply.status === ERR.rate) reply.retry = retryOf(results)
    return reply
  }

  /** Forget looked-up listings: they belong to the account of the token that fetched them. */
  function reset() {
    listings = {}
  }

  return { today, orders, test, reset }
}
