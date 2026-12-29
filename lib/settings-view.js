// What the settings page (in the Zepp phone app) shows, worked out from settings storage. Pure, so it is tested
// without the Zepp app.

import { ERR, KEYS, SCOPES } from './constants.js'
import { isObject, parseBody } from './parse.js'
import { looksLikeToken, maskToken, normalizeToken } from './token.js'

/** Connection test states. */
export const TEST = {
  none: 'none',
  checking: 'checking',
  ok: 'ok',
  partial: 'partial',
  auth: 'auth',
  rate: 'rate',
  offline: 'offline',
  server: 'server',
}

function read(storage, key) {
  try {
    const value = storage.getItem(key)
    return value === undefined || value === null ? null : String(value)
  } catch (e) {
    return null
  }
}

/**
 * @param {{ getItem: (key: string) => any }} storage
 * @returns {{ connected: boolean, masked: string, inputError: boolean, test: string, missing: string[], retry: number|null }}
 */
export function settingsModel(storage) {
  const token = normalizeToken(read(storage, KEYS.token) || '')
  const connected = looksLikeToken(token)
  const model = {
    connected,
    masked: connected ? maskToken(token) : '',
    inputError: read(storage, KEYS.inputError) === '1',
    test: TEST.none,
    missing: [],
    retry: null,
  }
  if (!connected) return model

  const request = read(storage, KEYS.testRequest)
  const result = parseBody(read(storage, KEYS.testResult))
  if (request === null) return model
  if (!isObject(result) || String(result.req) !== request) {
    model.test = TEST.checking
    return model
  }

  const status = typeof result.status === 'string' ? result.status : ''
  if (status === 'ok') model.test = TEST.ok
  else if (status === 'partial') model.test = TEST.partial
  else if (status === ERR.auth) model.test = TEST.auth
  else if (status === ERR.rate) model.test = TEST.rate
  else if (status === ERR.offline) model.test = TEST.offline
  else model.test = TEST.server

  if (typeof result.retry === 'number') model.retry = result.retry
  const scopes = isObject(result.scopes) ? result.scopes : {}
  for (let i = 0; i < SCOPES.length; i++) {
    if (scopes[SCOPES[i]] === ERR.scope) model.missing.push(SCOPES[i])
  }
  return model
}

/**
 * What to write when the seller submits the token field.
 * @returns {{ ok: true, token: string } | { ok: false }}
 */
export function acceptToken(input) {
  const token = normalizeToken(input)
  return looksLikeToken(token) ? { ok: true, token } : { ok: false }
}

/** A fresh id for a connection test request. */
export function testRequestId(now) {
  return String(now)
}
