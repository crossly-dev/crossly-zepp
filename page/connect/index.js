// Not connected: tells the seller how to connect, and checks again on request or when the side service reports
// that the token changed. It never redirects by itself on open, so a revoked token cannot bounce between pages.

import { BasePage } from '../../lib/vendor/zml-page.js'

import { CACHE_KEYS, METHODS, REQUEST_TIMEOUT } from '../../lib/constants.js'
import { fill } from '../../lib/format.js'
import { MODE, resolveView, retryMinutes } from '../../lib/view.js'
import { COLORS, PAGES, cache, createScreen, nowSeconds, switchTo, t } from '../ui/zos.js'

Page(
  BasePage({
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
      this.draw(null)
    },

    onDestroy() {
      this.state.alive = false
    },

    onCall(data) {
      if (data && data.method === METHODS.changed) this.check()
    },

    /** `noteKey` is the result of the last check, or null before the first one. */
    draw(noteKey, retry) {
      const screen = this.state.screen
      if (!screen) return
      screen.clear()
      screen.title(t('connect_title'))
      if (noteKey) screen.note(fill(t(noteKey), { min: retryMinutes(retry) }), COLORS.warn)
      screen.body(t('connect_step_1'))
      screen.body(t('connect_step_2'))
      screen.body(t('connect_step_3'))
      screen.note(t('connect_scopes'))
      screen.button(t(this.state.busy ? 'connect_checking' : 'connect_check'), () => this.check())
      screen.end()
    },

    check() {
      if (this.state.busy || !this.state.alive) return
      this.state.busy = true
      this.draw(null)

      let request
      try {
        request = this.request({ method: METHODS.today }, { timeout: REQUEST_TIMEOUT.today })
      } catch (e) {
        request = Promise.reject(e)
      }
      request.then(
        (reply) => this.finish(reply, false),
        () => this.finish(null, true),
      )
    },

    finish(reply, failed) {
      this.state.busy = false
      if (!this.state.alive) return
      const view = resolveView({ reply, failed, cached: null, now: nowSeconds() })
      if (view.mode === MODE.data) {
        cache().save(CACHE_KEYS.today, reply)
        switchTo(PAGES.today)
        return
      }
      if (view.mode === MODE.connect) this.draw('connect_still')
      else this.draw(view.messageKey, view.retry)
    },
  }),
)
