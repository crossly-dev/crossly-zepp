// The watch's cache of the last good answers, so the numbers stay visible (with their age) when the phone is
// out of reach. `storage` is the watch's local storage behind a tiny get/set/remove interface.

import { CACHE_KEYS } from './constants.js'
import { isObject } from './parse.js'

const VERSION = 1

export function createCache(storage) {
  function load(key) {
    let raw = null
    try {
      raw = storage.get(key)
    } catch (e) {
      return null
    }
    if (typeof raw !== 'string' || raw === '') return null
    let entry
    try {
      entry = JSON.parse(raw)
    } catch (e) {
      return null
    }
    if (!isObject(entry) || entry.v !== VERSION || !isObject(entry.d)) return null
    const at = typeof entry.d.at === 'number' ? entry.d.at : null
    if (at === null) return null
    return entry.d
  }

  /** Stores a successful reply (it carries its own `at` time in epoch seconds). Returns false when it could not. */
  function save(key, reply) {
    if (!isObject(reply) || reply.ok !== 1 || typeof reply.at !== 'number') return false
    try {
      storage.set(key, JSON.stringify({ v: VERSION, d: reply }))
      return true
    } catch (e) {
      return false
    }
  }

  /** Forget everything: the token was removed or rejected, so the numbers are no longer this watch's to show. */
  function clear() {
    const keys = [CACHE_KEYS.today, CACHE_KEYS.orders]
    for (let i = 0; i < keys.length; i++) {
      try {
        storage.remove(keys[i])
      } catch (e) {
        // nothing to do
      }
    }
  }

  return { load, save, clear }
}
