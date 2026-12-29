// One shared record of what the fakes saw. `reset()` starts a clean watch.

export const ROUND = 'round'
export const SQUARE = 'square'

export const DEVICES = {
  round480: { width: 480, height: 480, screenShape: ROUND, designWidth: 480 },
  round360: { width: 360, height: 360, screenShape: ROUND, designWidth: 480 },
  square390: { width: 390, height: 450, screenShape: SQUARE, designWidth: 390 },
  square320: { width: 320, height: 380, screenShape: SQUARE, designWidth: 390 },
}

export function reset(device) {
  globalThis.__zepp = {
    device: device || DEVICES.round480,
    widgets: [],
    created: 0,
    nav: [],
    storage: {},
    requests: [],
    /** (data, options) => Promise: what the phone answers. Default: never answers. */
    request: null,
    calls: [],
    measureThrows: false,
  }
  return globalThis.__zepp
}

export function zepp() {
  return globalThis.__zepp || reset()
}
