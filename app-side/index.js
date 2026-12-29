// Side Service entry. It runs inside the Zepp app on the phone, has no screen, and is the only part of the app
// that touches the network: the watch has no HTTP of its own.
//
// This file is a thin adapter over lib/side.js (tested under Node). It hands over the three things that only exist
// here: the settings storage, `fetch`, and ZML's `call` to notify the watch. The token is never logged.

import { BaseSideService } from '@zeppos/zml/base-side'

import { ERR } from '../lib/constants.js'
import { createSide } from '../lib/side.js'

let side = null

/** The phone's IANA time zone ("America/Chicago"), or null when the engine cannot tell. */
function timeZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return typeof zone === 'string' ? zone : null
  } catch (e) {
    return null
  }
}

AppSideService(
  BaseSideService({
    onInit() {
      side = createSide({
        storage: settings.settingsStorage,
        fetchImpl: (options) => fetch(options),
        notify: (payload) => this.call(payload),
        timeZone,
      })
      // A connection test the settings page asked for while this service was not running.
      side.start().catch(() => {})
    },

    onRequest(req, res) {
      const pending = side ? side.handle(req) : null
      // Not one of ours: leave it to ZML's built-in handlers.
      if (pending === null) return
      pending.then(
        (reply) => res(null, reply),
        () => res(null, { ok: 0, err: ERR.server }),
      )
    },

    onSettingsChange(event) {
      if (side) side.settingsChanged(event).catch(() => {})
    },

    onRun() {},

    onDestroy() {
      side = null
    },
  }),
)
