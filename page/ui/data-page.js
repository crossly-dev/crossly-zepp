// The shared behavior of the two pages that load from the phone (Today and Orders):
// show the cached reply at once, ask the side service, then draw fresh data, cached data with a note, an error
// with "Try again", or switch to Not connected. The decision itself is lib/view.js (tested); this file only
// wires it to the ZML page and the screen.

import { METHODS } from '../../lib/constants.js'
import { DEMO, demoReply } from '../../lib/demo.js'
import { later } from '../../lib/later.js'
import { fill, formatAge } from '../../lib/format.js'
import { MODE, resolveView, retryMinutes } from '../../lib/view.js'
import { COLORS, PAGES, cache, createScreen, nowSeconds, switchTo, t } from './zos.js'

/** The grey line under the data: "Can't reach your phone. Showing saved numbers." plus "Updated 5 min ago". */
export function drawNotes(screen, view) {
  if (view.noteKey) {
    const text = fill(t(view.noteKey), { min: retryMinutes(view.retry) })
    screen.note(text, view.stale && view.noteKey !== 'stale_updating' ? COLORS.warn : COLORS.muted)
  }
  if (typeof view.age === 'number') screen.note(fill(t('updated'), { age: formatAge(view.age, t) }))
}

/**
 * @param {object} spec
 * @param {string} spec.method the side service method
 * @param {string} spec.cacheKey
 * @param {number} spec.timeout milliseconds
 * @param {string} spec.titleKey
 * @param {(screen: object, view: object, page: object) => void} spec.draw draws the data rows
 * @returns {object} options for ZML's BasePage
 */
export function dataPage(spec) {
  return {
    state: {
      alive: false,
      busy: false,
      screen: null,
    },

    onInit() {
      this.state.alive = true
      this.state.busy = false
    },

    build() {
      this.state.screen = createScreen()
      this.load()
    },

    onDestroy() {
      this.state.alive = false
    },

    /** The side service says the token changed (connected, replaced or removed): ask again. */
    onCall(data) {
      if (data && data.method === METHODS.changed) this.load()
    },

    load() {
      if (this.state.busy || !this.state.alive) return
      this.state.busy = true
      const store = cache()
      const cached = store.load(spec.cacheKey)
      this.show(resolveView({ reply: null, failed: false, cached, now: nowSeconds() }))

      let request
      try {
        // A demo build (scripts/demo.mjs) answers with sample data here and never asks the phone. The answer
        // comes on a later task, as a real one does: a redraw in the moment the page is built shows nothing.
        request = DEMO
          ? later(demoReply(spec.method, nowSeconds()))
          : this.request({ method: spec.method }, { timeout: spec.timeout })
      } catch (e) {
        request = Promise.reject(e)
      }
      request.then(
        (reply) => this.finish(reply, false, cached),
        () => this.finish(null, true, cached),
      )
    },

    finish(reply, failed, cached) {
      this.state.busy = false
      if (!this.state.alive) return
      const store = cache()
      const view = resolveView({ reply, failed, cached, now: nowSeconds() })
      if (view.forget) store.clear()
      if (view.save) store.save(spec.cacheKey, reply)
      if (view.mode === MODE.connect) {
        switchTo(PAGES.connect)
        return
      }
      this.show(view)
    },

    show(view) {
      const screen = this.state.screen
      if (!screen) return
      screen.clear()
      screen.title(t(spec.titleKey))

      if (view.mode === MODE.loading) {
        screen.body(t('loading'), COLORS.muted)
      } else if (view.mode === MODE.error) {
        screen.body(fill(t(view.messageKey), { min: retryMinutes(view.retry) }))
        screen.button(t('action_retry'), () => this.load())
      } else {
        spec.draw(screen, view, this)
      }
      screen.end()
    },
  }
}
