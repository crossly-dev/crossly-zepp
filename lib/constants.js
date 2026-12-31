// Shared constants. Pure data: no Zepp OS imports, so every module in lib/ runs under plain Node.

export const APP_VERSION = '0.1.1'

/** The public seller API. Paths below are relative to this (see https://crossly.net/openapi/seller.json). */
export const API_BASE = 'https://crossly.net/api'

/** Revenue window of the Today screen, in days. */
export const REVENUE_DAYS = 30

/** The statuses where shipping is still the seller's job. The list filter takes one status per call. */
export const TO_SHIP_STATUSES = ['needs_fulfillment', 'label_purchased', 'late_shipment']

/** Rows asked for per status, and rows sent to the watch after the merge. */
export const PER_STATUS_LIMIT = 15
export const MAX_ORDERS = 20

/** Listing lookups (title, currency) running at once. */
export const LISTING_CONCURRENCY = 3

/** One HTTP call may take this long before it counts as offline. */
export const HTTP_TIMEOUT_MS = 20000

/** How long a looked-up listing title is reused by the side service. */
export const LISTING_TTL_MS = 30 * 60 * 1000

/** Longest title sent to the watch. */
export const MAX_TITLE_LENGTH = 64

/** Keys in the Zepp app's settings storage (phone). */
export const KEYS = {
  token: 'crossly.token',
  testRequest: 'crossly.test.request',
  testResult: 'crossly.test.result',
  inputError: 'crossly.input.error',
}

/** Request methods the watch sends to the side service, and the one-way call the side service sends back. */
export const METHODS = {
  today: 'crossly.today',
  orders: 'crossly.orders',
  status: 'crossly.status',
  changed: 'crossly.changed',
}

/** Watch request timeouts in milliseconds (BLE round trip plus the HTTP calls behind it). */
export const REQUEST_TIMEOUT = {
  today: 30000,
  orders: 50000,
  status: 10000,
}

/** Keys in the watch's local storage. */
export const CACHE_KEYS = {
  today: 'crossly.cache.today',
  orders: 'crossly.cache.orders',
}

/** Why a call failed. `auth` always wins: the watch goes back to Not connected. */
export const ERR = {
  auth: 'auth',
  scope: 'scope',
  rate: 'rate',
  offline: 'offline',
  server: 'server',
}

/** The read scopes the token needs, in the order the settings page lists them. */
export const SCOPES = ['analytics:read', 'orders:read', 'inbox:read', 'listings:read']
