import assert from 'node:assert/strict'
import { test } from 'node:test'

import { arr, bool, epochSeconds, int, num, obj, parseBody, str } from '../lib/parse.js'
import { looksLikeToken, maskToken, normalizeToken, redact } from '../lib/token.js'
import { TOKEN } from './helpers.js'

test('str trims, rejects empty text and other types', () => {
  assert.equal(str({ a: '  hi ' }, 'a'), 'hi')
  assert.equal(str({ a: '   ' }, 'a'), null)
  assert.equal(str({ a: 7 }, 'a'), '7')
  assert.equal(str({ a: null }, 'a'), null)
  assert.equal(str({ a: {} }, 'a'), null)
  assert.equal(str(null, 'a'), null)
})

test('num and int accept numbers and numeric strings only', () => {
  assert.equal(num({ a: 1.5 }, 'a'), 1.5)
  assert.equal(num({ a: '12.25' }, 'a'), 12.25)
  assert.equal(num({ a: 'abc' }, 'a'), null)
  assert.equal(num({ a: '' }, 'a'), null)
  assert.equal(num({ a: Infinity }, 'a'), null)
  assert.equal(num({ a: true }, 'a'), null)
  assert.equal(int({ a: 3.9 }, 'a'), 3)
  assert.equal(int({ a: -3.9 }, 'a'), -3)
  assert.equal(int({}, 'a'), null)
})

test('bool, obj and arr never throw on the wrong shape', () => {
  assert.equal(bool({ a: true }, 'a'), true)
  assert.equal(bool({ a: 'true' }, 'a'), null)
  assert.deepEqual(obj({ a: { b: 1 } }, 'a'), { b: 1 })
  assert.equal(obj({ a: [1] }, 'a'), null)
  assert.equal(obj(undefined, 'a'), null)
  assert.deepEqual(arr({ a: [1, 2] }, 'a'), [1, 2])
  assert.deepEqual(arr({ a: 'x' }, 'a'), [])
  assert.deepEqual(arr(null, 'a'), [])
})

test('parseBody takes an object or a JSON string', () => {
  assert.deepEqual(parseBody({ a: 1 }), { a: 1 })
  assert.deepEqual(parseBody('{"a":1}'), { a: 1 })
  assert.equal(parseBody('<html>captive portal</html>'), null)
  assert.equal(parseBody(''), null)
  assert.equal(parseBody('12'), null)
  assert.equal(parseBody(undefined), null)
})

test('epochSeconds reads ISO timestamps', () => {
  assert.equal(epochSeconds('2026-12-28T17:00:00.000Z'), 1798477200)
  assert.equal(epochSeconds('not a date'), null)
  assert.equal(epochSeconds(null), null)
})

test('normalizeToken cleans what a phone keyboard pastes', () => {
  assert.equal(normalizeToken('  ' + TOKEN + '\n'), TOKEN)
  assert.equal(normalizeToken('Bearer ' + TOKEN), TOKEN)
  assert.equal(normalizeToken('"' + TOKEN + '"'), TOKEN)
  assert.equal(normalizeToken(TOKEN.slice(0, 20) + ' ' + TOKEN.slice(20)), TOKEN)
  assert.equal(normalizeToken(undefined), '')
})

test('looksLikeToken checks the shape only', () => {
  assert.equal(looksLikeToken(TOKEN), true)
  assert.equal(looksLikeToken('crossly_pat_'), false)
  assert.equal(looksLikeToken('sk_live_1234567890abcdef'), false)
  assert.equal(looksLikeToken('crossly_pat_has space here'), false)
  assert.equal(looksLikeToken(''), false)
  assert.equal(looksLikeToken(null), false)
})

test('maskToken shows only the last four characters', () => {
  const masked = maskToken(TOKEN)
  assert.equal(masked, 'crossly_pat_....abcd')
  assert.equal(masked.includes(TOKEN.slice(12, 30)), false)
  assert.equal(maskToken(''), '')
})

test('redact removes the token from any text', () => {
  assert.equal(redact('Authorization: Bearer ' + TOKEN, TOKEN), 'Authorization: Bearer [token]')
  assert.equal(redact('nothing here', TOKEN), 'nothing here')
})
