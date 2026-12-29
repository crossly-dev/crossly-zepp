import assert from 'node:assert/strict'
import { test } from 'node:test'

import { KEYS } from '../lib/constants.js'
import { TEST, acceptToken, settingsModel, testRequestId } from '../lib/settings-view.js'
import { TOKEN, memoryStorage } from './helpers.js'

function result(req, status, scopes, extra) {
  return JSON.stringify(Object.assign({ req, at: 1798480000, status, scopes: scopes || {} }, extra))
}

test('no token: not connected, nothing else to show', () => {
  assert.deepEqual(settingsModel(memoryStorage({})), {
    connected: false,
    masked: '',
    inputError: false,
    test: TEST.none,
    missing: [],
    retry: null,
  })
})

test('a saved token is shown masked, never in full', () => {
  const model = settingsModel(memoryStorage({ [KEYS.token]: TOKEN }))
  assert.equal(model.connected, true)
  assert.equal(model.masked, 'crossly_pat_....abcd')
  assert.equal(JSON.stringify(model).includes(TOKEN), false)
  assert.equal(model.test, TEST.none)
})

test('a test that has no matching result yet is checking', () => {
  assert.equal(settingsModel(memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r2' })).test, TEST.checking)
  const stale = memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r2', [KEYS.testResult]: result('r1', 'ok') })
  assert.equal(settingsModel(stale).test, TEST.checking)
  const corrupt = memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r2', [KEYS.testResult]: 'oops' })
  assert.equal(settingsModel(corrupt).test, TEST.checking)
})

test('test results map to what the page says', () => {
  const model = (status, scopes, extra) =>
    settingsModel(memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: 'r1', [KEYS.testResult]: result('r1', status, scopes, extra) }))
  assert.equal(model('ok').test, TEST.ok)
  assert.equal(model('auth').test, TEST.auth)
  assert.equal(model('offline').test, TEST.offline)
  assert.equal(model('server').test, TEST.server)
  assert.equal(model('anything else').test, TEST.server)
  const limited = model('rate', {}, { retry: 90 })
  assert.equal(limited.test, TEST.rate)
  assert.equal(limited.retry, 90)
  const partial = model('partial', { 'analytics:read': 'ok', 'orders:read': 'scope', 'inbox:read': 'ok', 'listings:read': 'scope' })
  assert.equal(partial.test, TEST.partial)
  assert.deepEqual(partial.missing, ['orders:read', 'listings:read'])
})

test('a numeric request id matches its result', () => {
  const storage = memoryStorage({ [KEYS.token]: TOKEN, [KEYS.testRequest]: '1798480000123', [KEYS.testResult]: result(1798480000123, 'ok') })
  assert.equal(settingsModel(storage).test, TEST.ok)
})

test('the input error flag and a junk stored token', () => {
  assert.equal(settingsModel(memoryStorage({ [KEYS.inputError]: '1' })).inputError, true)
  const junk = settingsModel(memoryStorage({ [KEYS.token]: 'not a token', [KEYS.testRequest]: 'r1' }))
  assert.equal(junk.connected, false)
  assert.equal(junk.test, TEST.none)
})

test('settingsModel never throws when storage does', () => {
  const broken = {
    getItem: () => {
      throw new Error('storage')
    },
  }
  assert.equal(settingsModel(broken).connected, false)
})

test('acceptToken cleans and checks what was pasted', () => {
  assert.deepEqual(acceptToken('  Bearer ' + TOKEN + '\n'), { ok: true, token: TOKEN })
  assert.deepEqual(acceptToken('hunter2'), { ok: false })
  assert.deepEqual(acceptToken(''), { ok: false })
  assert.deepEqual(acceptToken(undefined), { ok: false })
})

test('testRequestId is a string', () => {
  assert.equal(testRequestId(1798480000123), '1798480000123')
})
