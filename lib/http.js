// The read-only client for the Crossly seller API, used by the side service on the phone.
//
// `fetchImpl` is the side service's global `fetch`, which takes ONE object with only url, method, headers and body
// (docs.zepp.com/docs/reference/side-service-api/fetch). It is injected so this file runs under plain Node in tests.
// GET only: the watch app writes nothing. The token is read per call and never logged.

import { API_BASE, ERR, HTTP_TIMEOUT_MS } from './constants.js'
import { kindForErrorBody, kindForStatus, retryAfterSeconds } from './errors.js'
import { isObject, parseBody } from './parse.js'

/** "https://crossly.net/api/v1/orders?status=late_shipment&limit=15" */
export function buildUrl(base, path, query) {
  let url = String(base).replace(/\/+$/, '') + '/v1/' + String(path).replace(/^\/+/, '')
  const pairs = []
  if (isObject(query)) {
    const keys = Object.keys(query)
    for (let i = 0; i < keys.length; i++) {
      const value = query[keys[i]]
      if (value === null || value === undefined || value === '') continue
      pairs.push(encodeURIComponent(keys[i]) + '=' + encodeURIComponent(String(value)))
    }
  }
  if (pairs.length > 0) url += '?' + pairs.join('&')
  return url
}

function withTimeout(promise, ms, timers) {
  return new Promise((resolve, reject) => {
    let done = false
    const timer = timers.setTimeout(() => {
      if (done) return
      done = true
      reject(new Error('timeout'))
    }, ms)
    promise.then(
      (value) => {
        if (done) return
        done = true
        timers.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        if (done) return
        done = true
        timers.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** An HTTP status carried by a thrown error (`status`, `statusCode` or `response.status`), else null. */
function statusOfError(error) {
  if (!isObject(error)) return null
  const candidates = [error.status, error.statusCode, isObject(error.response) ? error.response.status : undefined]
  for (let i = 0; i < candidates.length; i++) {
    const value = candidates[i]
    if (typeof value === 'number' && value >= 100 && value <= 599) return value
  }
  return null
}

async function readBody(response) {
  if (!isObject(response)) return null
  if (response.body !== undefined && response.body !== null) {
    const parsed = parseBody(response.body)
    if (parsed !== null) return parsed
  }
  // A standard Response object (some hosts): the body is behind json().
  if (typeof response.json === 'function') {
    try {
      const parsed = await response.json()
      return typeof parsed === 'object' && parsed !== null ? parsed : null
    } catch (e) {
      return null
    }
  }
  return null
}

/**
 * @param {object} deps
 * @param {(options: {url: string, method: string, headers: object}) => Promise<any>} deps.fetchImpl
 * @param {() => string|null} deps.getToken
 * @returns {{ get: (path: string, query?: object) => Promise<{ok: true, data: object} | {ok: false, kind: string, retry?: number}> }}
 */
export function createHttp(deps) {
  const fetchImpl = deps.fetchImpl
  const getToken = deps.getToken
  const base = deps.base || API_BASE
  const timeoutMs = deps.timeoutMs || HTTP_TIMEOUT_MS
  const timers = deps.timers || { setTimeout, clearTimeout }

  /** Never rejects: every outcome is a result object. */
  async function get(path, query) {
    const token = getToken()
    if (typeof token !== 'string' || token === '') return { ok: false, kind: ERR.auth }

    let response
    try {
      response = await withTimeout(
        Promise.resolve().then(() =>
          fetchImpl({
            url: buildUrl(base, path, query),
            method: 'GET',
            headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          }),
        ),
        timeoutMs,
        timers,
      )
    } catch (e) {
      // Some hosts reject for an HTTP error status instead of resolving: keep the meaning of a 401, 403 or 429.
      const rejectedStatus = statusOfError(e)
      const rejectedKind = rejectedStatus === null ? null : kindForStatus(rejectedStatus)
      if (rejectedKind) {
        const rejected = { ok: false, kind: rejectedKind }
        if (rejectedKind === ERR.rate) rejected.retry = retryAfterSeconds(isObject(e) ? e.headers : null, null)
        return rejected
      }
      // DNS, no connection, TLS, timeout. The error text is not kept: it could carry the request.
      return { ok: false, kind: ERR.offline }
    }

    const body = await readBody(response)
    const status = isObject(response) && typeof response.status === 'number' ? response.status : null

    let kind
    if (status !== null) kind = kindForStatus(status)
    else kind = kindForErrorBody(body) // no status from the host: judge by the error envelope, else treat as 200

    if (kind) {
      const failure = { ok: false, kind }
      if (kind === ERR.rate) failure.retry = retryAfterSeconds(isObject(response) ? response.headers : null, body)
      return failure
    }
    // A 2xx without a JSON object: a proxy or captive portal page.
    if (!isObject(body)) return { ok: false, kind: ERR.server }
    return { ok: true, data: body }
  }

  return { get }
}
