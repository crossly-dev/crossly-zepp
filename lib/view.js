// Decides what a watch screen shows from three inputs: the reply of the side service (if any), whether the request
// failed outright (phone out of reach, Zepp app closed, timeout), and the cached last good reply.

import { ERR } from './constants.js'
import { isObject } from './parse.js'

/** Screen modes. */
export const MODE = {
  loading: 'loading',
  data: 'data',
  error: 'error',
  connect: 'connect',
}

/** The message shown when there is nothing cached to fall back to. */
const ERROR_KEYS = {
  unreachable: 'error_phone',
  offline: 'error_network',
  rate: 'error_rate',
  scope: 'error_forbidden',
  server: 'error_server',
}

/** The one line shown above cached numbers. */
const STALE_KEYS = {
  unreachable: 'stale_phone',
  offline: 'stale_network',
  rate: 'stale_rate',
  scope: 'stale_server',
  server: 'stale_server',
}

/** The one line shown under fresh numbers when part of the answer is missing. */
const PARTIAL_KEYS = {
  scope: 'partial_scope',
  rate: 'partial_rate',
  offline: 'partial_network',
  server: 'partial_server',
}

function ageOf(data, nowSeconds) {
  return typeof data.at === 'number' ? Math.max(0, nowSeconds - data.at) : null
}

/**
 * @param {object} input
 * @param {object|null} input.reply what the side service answered, if it answered
 * @param {boolean} input.failed true when the request itself failed (no answer from the phone)
 * @param {object|null} input.cached the last good reply from lib/cache.js
 * @param {number} input.now epoch seconds
 * @returns {{ mode: string, data?: object, stale?: boolean, age?: number|null, noteKey?: string|null,
 *            messageKey?: string, retry?: number, save?: boolean, forget?: boolean }}
 */
export function resolveView(input) {
  const reply = isObject(input.reply) ? input.reply : null
  const cached = isObject(input.cached) ? input.cached : null
  const now = input.now

  if (reply && reply.ok === 1) {
    const flags = Array.isArray(reply.f) ? reply.f : []
    let noteKey = null
    for (let i = 0; i < flags.length && noteKey === null; i++) noteKey = PARTIAL_KEYS[flags[i]] || null
    return { mode: MODE.data, data: reply, stale: false, age: ageOf(reply, now), noteKey, save: true }
  }

  if (reply && reply.ok === 0 && reply.err === ERR.auth) {
    // The token is missing, revoked or expired: back to Not connected, and drop numbers that are not ours to show.
    return { mode: MODE.connect, forget: true }
  }

  // Still waiting for the first answer.
  if (!reply && !input.failed) {
    if (cached) return { mode: MODE.data, data: cached, stale: true, age: ageOf(cached, now), noteKey: 'stale_updating' }
    return { mode: MODE.loading }
  }

  const reason = reply && typeof reply.err === 'string' && ERROR_KEYS[reply.err] ? reply.err : reply ? 'server' : 'unreachable'
  const retry = reply && typeof reply.retry === 'number' ? reply.retry : null

  if (cached) {
    const view = { mode: MODE.data, data: cached, stale: true, age: ageOf(cached, now), noteKey: STALE_KEYS[reason] }
    if (retry !== null) view.retry = retry
    return view
  }
  const view = { mode: MODE.error, messageKey: ERROR_KEYS[reason] }
  if (retry !== null) view.retry = retry
  return view
}

/** Whole minutes to wait for a rate limit, at least 1. */
export function retryMinutes(seconds) {
  if (typeof seconds !== 'number' || !isFinite(seconds) || seconds <= 0) return 1
  return Math.max(1, Math.ceil(seconds / 60))
}
