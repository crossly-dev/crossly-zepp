// Shared test doubles. No Zepp OS SDK is needed: lib/ takes everything it needs as arguments.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

export const TOKEN = 'crossly_pat_test0000000000000000abcd'

/** The msgid -> msgstr pairs of a .po file. */
export function readPo(relativePath) {
  const text = readFileSync(join(ROOT, relativePath), 'utf8')
  const entries = {}
  const pattern = /msgid "((?:[^"\\]|\\.)*)"\s*\r?\nmsgstr "((?:[^"\\]|\\.)*)"/g
  let match
  while ((match = pattern.exec(text)) !== null) entries[match[1]] = match[2]
  return entries
}

/** A `t(key)` backed by the real English strings of the watch app. */
export function englishT() {
  const entries = readPo('page/i18n/en-US.po')
  return (key) => {
    if (!(key in entries)) throw new Error('missing i18n key: ' + key)
    return entries[key]
  }
}

/** An in-memory stand-in for the Zepp app's settingsStorage. */
export function memoryStorage(initial) {
  const data = Object.assign({}, initial)
  return {
    data,
    getItem: (key) => (key in data ? data[key] : undefined),
    setItem: (key, value) => {
      data[key] = String(value)
    },
    removeItem: (key) => {
      delete data[key]
    },
  }
}

/**
 * A fake of the side service's `fetch`. `routes` maps "path?query" (or just the path) under /api/v1/ to a response
 * `{ status, body, headers }`, a function returning one, or the string "throw" for a network failure.
 */
export function fakeFetch(routes) {
  const calls = []
  const fetchImpl = (options) => {
    calls.push(options)
    const full = options.url.replace('https://crossly.net/api/v1/', '')
    const path = full.split('?')[0]
    let route = full in routes ? routes[full] : routes[path]
    if (typeof route === 'function') route = route(options)
    if (route === undefined) return Promise.resolve({ status: 404, body: { error: { code: 'not_found', message: 'x' } } })
    if (route === 'throw') return Promise.reject(new Error('network down'))
    return Promise.resolve(route)
  }
  fetchImpl.calls = calls
  return fetchImpl
}

export function ok(body) {
  return { status: 200, body }
}

export function fail(status, code, headers) {
  return { status, headers: headers || {}, body: { error: { code: code || 'error', message: 'x' }, correlationId: 'c1' } }
}

export function orderRow(overrides) {
  return Object.assign(
    {
      id: 'ord_1',
      platform: 'ebay',
      status: 'needs_fulfillment',
      buyerUsername: 'buyer_one',
      buyerAddress: { name: 'Pat Buyer', line1: '1 Main St', city: 'Austin', state: 'TX', zip: '78701', country: 'US' },
      buyerCompany: null,
      salePrice: 25,
      detailsPending: false,
      quantity: 1,
      orderNumber: null,
      platformOrderId: '12-34567-89012',
      sku: 'SKU-1',
      listingId: 'lst_1',
      itemTitle: 'Vintage denim jacket',
      createdAt: '2026-12-28T17:00:00.000Z',
      shipByAt: '2026-12-30T17:00:00.000Z',
    },
    overrides,
  )
}
