// The only watch-side file (besides the ZML base classes) that imports Zepp OS modules. Everything else in page/
// goes through these few functions, and all logic lives in lib/ where it is tested under plain Node.

import { createWidget, deleteWidget, widget, align, text_style, getTextLayout } from '@zos/ui'
import { push, replace } from '@zos/router'
import { LocalStorage } from '@zos/storage'
import { getText } from '@zos/i18n'
import { getDeviceInfo, SCREEN_SHAPE_SQUARE } from '@zos/device'
import { px } from '@zos/utils'

import { createCache } from '../../lib/cache.js'
import { estimateTextHeight, metrics } from '../../lib/layout.js'

export const PAGES = {
  today: 'page/today/index',
  orders: 'page/orders/index',
  order: 'page/order/index',
  connect: 'page/connect/index',
}

export const COLORS = {
  background: 0x000000,
  text: 0xffffff,
  muted: 0x9aa0a6,
  accent: 0x2fd39a,
  warn: 0xf5b041,
  primary: 0x0e8a5f,
  primaryPressed: 0x0b6b4a,
  secondary: 0x2a2f36,
  secondaryPressed: 0x3a4048,
}

/** The English (or translated) string of a key in page/i18n/*.po. */
export function t(key) {
  return getText(key)
}

export function nowSeconds() {
  return Math.floor(Date.now() / 1000)
}

export function goTo(url, params) {
  if (params === undefined) push({ url })
  else push({ url, params })
}

export function switchTo(url) {
  replace({ url })
}

let storageInstance = null
function storage() {
  if (storageInstance === null) storageInstance = new LocalStorage()
  return storageInstance
}

/** The cache of last good replies, on the watch's local storage (permission device:os.local_storage). */
export function cache() {
  return createCache({
    get: (key) => storage().getItem(key, ''),
    set: (key, value) => storage().setItem(key, value),
    remove: (key) => storage().removeItem(key),
  })
}

function measure(text, size, width) {
  const fallback = estimateTextHeight(text, size, width)
  try {
    const layout = getTextLayout(text, { text_size: size, text_width: width, wrapped: 1 })
    if (layout && typeof layout.height === 'number' && layout.height > 0) return Math.ceil(layout.height) + px(4)
  } catch (e) {
    // fall through
  }
  return fallback
}

/**
 * A page drawn as one column from top to bottom. The page scrolls by itself when the column is taller than the
 * screen. `clear()` removes everything so a new state can be drawn.
 */
export function createScreen() {
  const info = getDeviceInfo()
  const m = metrics({ width: info.width, height: info.height, round: info.screenShape !== SCREEN_SHAPE_SQUARE }, px)
  let widgets = []
  let y = m.top

  function add(type, options) {
    const created = createWidget(type, options)
    widgets.push(created)
    return created
  }

  function text(value, size, color, centered) {
    const content = String(value)
    const height = Math.max(measure(content, size, m.w), Math.ceil(size * 1.3))
    add(widget.TEXT, {
      x: m.x,
      y,
      w: m.w,
      h: height,
      text: content,
      text_size: size,
      color,
      align_h: centered ? align.CENTER_H : align.LEFT,
      align_v: align.CENTER_V,
      text_style: text_style.WRAP,
    })
    y += height
  }

  const screen = {
    metrics: m,

    clear() {
      for (let i = 0; i < widgets.length; i++) {
        try {
          deleteWidget(widgets[i])
        } catch (e) {
          // already gone
        }
      }
      widgets = []
      y = m.top
    },

    space(amount) {
      y += amount === undefined ? m.gap : amount
    },

    title(value) {
      text(value, m.font.title, COLORS.text, true)
      y += m.gap
    },

    /** A small grey caption above a value. */
    label(value) {
      text(value, m.font.label, COLORS.muted, m.round)
    },

    /** A big number. */
    value(content, color) {
      text(content, m.font.value, color === undefined ? COLORS.text : color, m.round)
      y += m.gap
    },

    /** A fact on the detail screen: normal sized text under its label. */
    fact(content) {
      text(content, m.font.body, COLORS.text, m.round)
      y += m.gap
    },

    body(content, color) {
      text(content, m.font.body, color === undefined ? COLORS.text : color, m.round)
      y += m.gap
    },

    note(content, color) {
      text(content, m.font.label, color === undefined ? COLORS.muted : color, m.round)
      y += m.gap
    },

    button(label, onClick, secondary) {
      add(widget.BUTTON, {
        x: m.x,
        y,
        w: m.w,
        h: m.buttonHeight,
        text: String(label),
        text_size: m.font.button,
        color: COLORS.text,
        radius: m.radius,
        normal_color: secondary ? COLORS.secondary : COLORS.primary,
        press_color: secondary ? COLORS.secondaryPressed : COLORS.primaryPressed,
        click_func: () => {
          onClick()
        },
      })
      y += m.buttonHeight + m.gap
    },

    /** Leaves room under the last row so it can scroll clear of a round screen's narrow bottom. */
    end() {
      add(widget.FILL_RECT, { x: 0, y, w: m.width, h: m.bottom, color: COLORS.background })
      y += m.bottom
    },
  }
  return screen
}
