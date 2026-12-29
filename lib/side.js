// The side service's behavior, free of Zepp globals so it can be tested: app-side/index.js passes in the settings
// storage, `fetch`, and a way to notify the watch.
//
// Settings storage keys (lib/constants.js KEYS):
//   crossly.token          the Personal Access Token, written by the settings page
//   crossly.test.request   an id the settings page writes to ask for a connection test
//   crossly.test.result    JSON { req, at, status, scopes, retry? } written here; never contains the token

import { ERR, KEYS, METHODS } from './constants.js'
import { createHttp } from './http.js'
import { createService } from './service.js'
import { isObject, parseBody } from './parse.js'
import { looksLikeToken, normalizeToken } from './token.js'

/**
 * @param {object} deps
 * @param {{ getItem: (key: string) => any, setItem: (key: string, value: string) => void }} deps.storage
 * @param {(options: object) => Promise<any>} deps.fetchImpl
 * @param {(payload: object) => any} [deps.notify] one-way message to the watch; may throw or reject when it is away
 * @param {() => number} [deps.now]
 * @param {() => string|null} [deps.timeZone]
 * @param {object} [deps.timers]
 */
export function createSide(deps) {
  const storage = deps.storage
  const now = deps.now || (() => Date.now())
  const notify = deps.notify || (() => {})

  function readToken() {
    let raw = null
    try {
      raw = storage.getItem(KEYS.token)
    } catch (e) {
      raw = null
    }
    const token = normalizeToken(typeof raw === 'string' ? raw : '')
    return looksLikeToken(token) ? token : null
  }

  function read(key) {
    try {
      const value = storage.getItem(key)
      return value === undefined || value === null ? null : String(value)
    } catch (e) {
      return null
    }
  }

  const http = createHttp({
    fetchImpl: deps.fetchImpl,
    getToken: readToken,
    timers: deps.timers,
    timeoutMs: deps.timeoutMs,
    base: deps.base,
  })
  const service = createService({ http, now, timeZone: deps.timeZone })

  let testRun = 0

  /** Runs the connection test for the current request id and stores the outcome for the settings page. */
  async function runTest() {
    const request = read(KEYS.testRequest)
    if (request === null) return null
    const run = ++testRun
    const outcome = readToken() === null ? { status: ERR.auth, scopes: {} } : await service.test()
    // A newer test started while this one was on the network: let that one write the result.
    if (run !== testRun) return null
    const result = { req: request, at: Math.floor(now() / 1000), status: outcome.status, scopes: outcome.scopes }
    if (outcome.retry) result.retry = outcome.retry
    try {
      storage.setItem(KEYS.testResult, JSON.stringify(result))
    } catch (e) {
      // The settings page then keeps showing "Checking": nothing else to do from here.
    }
    return result
  }

  function tellWatch() {
    try {
      const sent = notify({ method: METHODS.changed })
      if (sent && typeof sent.catch === 'function') sent.catch(() => {})
    } catch (e) {
      // The watch app is closed or out of range. It asks again the next time it opens.
    }
  }

  /** A test the settings page asked for while the side service was not running. */
  function pendingTest() {
    const request = read(KEYS.testRequest)
    if (request === null) return false
    const result = parseBody(read(KEYS.testResult))
    return !(isObject(result) && String(result.req) === request)
  }

  return {
    /** Call from the side service's onInit. */
    start() {
      return pendingTest() ? runTest() : Promise.resolve(null)
    },

    /**
     * A request from the watch. Returns a promise of the reply, or null for a method that is not ours (so the
     * caller leaves it to other handlers).
     */
    handle(request) {
      const method = isObject(request) ? request.method : null
      if (method === METHODS.status) return Promise.resolve({ ok: 1, connected: readToken() !== null ? 1 : 0 })
      if (method === METHODS.today) {
        return readToken() === null ? Promise.resolve({ ok: 0, err: ERR.auth }) : service.today().catch(serverError)
      }
      if (method === METHODS.orders) {
        return readToken() === null ? Promise.resolve({ ok: 0, err: ERR.auth }) : service.orders().catch(serverError)
      }
      return null
    },

    /** A change in settings storage: `{ key, newValue, oldValue }`; `key` is null when everything was cleared. */
    settingsChanged(event) {
      const key = isObject(event) && typeof event.key === 'string' ? event.key : null
      if (key === KEYS.testResult || key === KEYS.inputError) return Promise.resolve(null)
      if (key === KEYS.testRequest) return runTest()
      if (key === KEYS.token || key === null) {
        service.reset()
        tellWatch()
        return runTest()
      }
      return Promise.resolve(null)
    },
  }
}

function serverError() {
  return { ok: 0, err: ERR.server }
}
