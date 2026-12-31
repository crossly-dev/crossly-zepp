// Sample data of the demo build (scripts/demo.mjs): what the side service would answer for a busy shop. Plain item
// names, invented buyers, no customer data and no other company's product names. The marketplace of an order is
// named, because that is what the app shows. Nothing imports this file while the demo switch (lib/demo.js) is off.
//
// The numbers and orders are the ones of the Garmin app's demo build, so the two stores show the same shop.

import { METHODS } from './constants.js'

export const DEMO = true

/** Only a demo build contains this string: scripts/inspect-zab.mjs searches every built file for it. */
export const DEMO_MARK = 'crossly-demo-build'

const MINUTE = 60
const DAY = 86400

/**
 * The reply of the side service for `method`, as if read at `now` (epoch seconds). Orders are in the packed wire
 * form of lib/orders.js: i id, t title, k sku, r reference, p cents, m marketplace, b buyer, a ship to,
 * s status index (0 to ship, 1 label bought, 2 late), d created, e ship by.
 */
export function demoReply(method, now) {
  if (method === DEMO_MARK) return null
  if (method === METHODS.today) return { ok: 1, at: now, rev: 481235, ship: 7, unread: 3 }
  if (method === METHODS.orders) {
    return {
      ok: 1,
      at: now,
      o: [
        { i: 'demo-5021', t: 'Vintage jeans, 32x30', k: 'JN-VTG-3230', r: '114-5021-7731', p: 6400, m: 'ebay', b: 'Maya Torres', a: 'Austin, TX', s: 0, d: now - 42 * MINUTE, e: now + 2 * DAY },
        { i: 'demo-5020', t: 'Running shoes, size 10', k: 'SH-RUN-10', r: '114-5020-7731', p: 11850, m: 'poshmark', b: 'jordan_k', a: 'Denver, CO', s: 1, d: now - 190 * MINUTE, e: now + 2 * DAY },
        { i: 'demo-5019', t: 'Glass mixing bowl set', k: 'GL-BOWL-4', r: '114-5019-7731', p: 3999, m: 'etsy', b: 'Sam Lee', a: 'Portland, OR', s: 0, d: now - 600 * MINUTE, e: now + DAY },
        { i: 'demo-5018', t: 'Linen shirt, medium', k: 'SH-LIN-M', r: '114-5018-7731', p: 2800, m: 'depop', b: 'vinylhead', a: 'Chicago, IL', s: 2, d: now - 4400 * MINUTE, e: now - DAY },
      ],
    }
  }
  return null
}
