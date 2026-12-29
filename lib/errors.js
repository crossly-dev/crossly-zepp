// Maps HTTP outcomes to the few failure kinds the watch can explain.
//
// Errors from the api are `{ error: { code, message, retryable, docsUrl }, correlationId }`. The status is what
// matters: 401 = the token is dead, 403 = a scope the token was not given, 429 = slow down.

import { ERR } from './constants.js'
import { isObject, num, obj, str } from './parse.js'

const DEFAULT_RETRY_SECONDS = 60
const MAX_RETRY_SECONDS = 3600

/** Highest first: when several calls fail in different ways, this one is reported. */
const PRIORITY = [ERR.auth, ERR.rate, ERR.offline, ERR.scope, ERR.server]

/** null for a 2xx status, else the failure kind. */
export function kindForStatus(status) {
  if (typeof status !== 'number' || !isFinite(status)) return ERR.offline
  if (status >= 200 && status < 300) return null
  if (status === 401) return ERR.auth
  if (status === 403) return ERR.scope
  if (status === 429) return ERR.rate
  if (status === 0) return ERR.offline
  return ERR.server
}

/**
 * The failure kind when the phone gave no status at all but the body is the api's error envelope. Used only as a
 * fallback: `code` is stable, so it is matched loosely by family.
 */
export function kindForErrorBody(body) {
  const error = obj(body, 'error')
  if (!error) return null
  const code = (str(error, 'code') || '').toLowerCase()
  if (/unauth|invalid_token|token_expired|token_revoked/.test(code)) return ERR.auth
  if (/forbidden|scope|permission/.test(code)) return ERR.scope
  if (/rate|too_many/.test(code)) return ERR.rate
  return ERR.server
}

function headerValue(headers, name) {
  if (!isObject(headers)) return null
  if (typeof headers.get === 'function') {
    try {
      const value = headers.get(name)
      if (value !== null && value !== undefined) return String(value)
    } catch (e) {
      // fall through to the plain object lookup
    }
  }
  const wanted = name.toLowerCase()
  const keys = Object.keys(headers)
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === wanted) {
      const value = headers[keys[i]]
      return Array.isArray(value) ? String(value[0]) : String(value)
    }
  }
  return null
}

/** Seconds to wait after a 429: the Retry-After header, else a field in the error, else one minute. */
export function retryAfterSeconds(headers, body) {
  let seconds = null
  const header = headerValue(headers, 'retry-after')
  if (header !== null && /^\s*\d+(\.\d+)?\s*$/.test(header)) seconds = Number(header)
  if (seconds === null) {
    const error = obj(body, 'error')
    const details = obj(error, 'details')
    seconds = num(details, 'retryAfter')
    if (seconds === null) seconds = num(error, 'retryAfter')
  }
  if (seconds === null || !(seconds > 0)) seconds = DEFAULT_RETRY_SECONDS
  return Math.min(MAX_RETRY_SECONDS, Math.max(1, Math.ceil(seconds)))
}

/** The one kind to report out of several, by priority; null when the list is empty. */
export function worstKind(kinds) {
  for (let i = 0; i < PRIORITY.length; i++) {
    if (kinds.indexOf(PRIORITY[i]) !== -1) return PRIORITY[i]
  }
  return kinds.length > 0 ? ERR.server : null
}

/** The distinct kinds of a list of results that failed, in priority order. */
export function failureKinds(results) {
  const seen = []
  for (let i = 0; i < results.length; i++) {
    const result = results[i]
    if (result && result.ok === false && seen.indexOf(result.kind) === -1) seen.push(result.kind)
  }
  return PRIORITY.filter((kind) => seen.indexOf(kind) !== -1)
}

/** The largest retry delay among rate limited results, or the default. */
export function retryOf(results) {
  let retry = 0
  for (let i = 0; i < results.length; i++) {
    const result = results[i]
    if (result && result.ok === false && result.kind === ERR.rate && result.retry > retry) retry = result.retry
  }
  return retry > 0 ? retry : DEFAULT_RETRY_SECONDS
}
