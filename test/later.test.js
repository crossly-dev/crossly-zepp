// lib/later.js: an answer that is ready at once must still arrive on a later task (see the file for why).

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { later } from '../lib/later.js'

test('later() does not settle in the current task, however many microtasks run', async () => {
  const runs = []
  let settled = false
  const promise = later('value', (run, ms) => runs.push({ run, ms }))
  promise.then(() => {
    settled = true
  })
  for (let i = 0; i < 10; i++) await Promise.resolve()
  assert.equal(settled, false)
  assert.equal(runs.length, 1)
  assert.equal(runs[0].ms, 0)
  runs[0].run()
  assert.equal(await promise, 'value')
  assert.equal(settled, true)
})

test('later() uses the real timer by default and keeps the value, including null', async () => {
  const order = []
  const promise = later(null).then((value) => order.push(['later', value]))
  await Promise.resolve().then(() => order.push(['microtask']))
  await promise
  assert.deepEqual(order, [['microtask'], ['later', null]])
})
