import { zepp } from './state.js'

export const widget = { TEXT: 'TEXT', BUTTON: 'BUTTON', FILL_RECT: 'FILL_RECT' }
export const align = { LEFT: 'left', CENTER_H: 'center_h', CENTER_V: 'center_v' }
export const text_style = { WRAP: 'wrap', ELLIPSIS: 'ellipsis', NONE: 'none' }

export function createWidget(type, options) {
  if (!(type in widget)) throw new Error('unknown widget type: ' + type)
  for (const key of ['x', 'y', 'w', 'h']) {
    if (typeof options[key] !== 'number' || !isFinite(options[key])) throw new Error(type + ' needs a numeric ' + key)
  }
  const created = { type, options }
  zepp().widgets.push(created)
  zepp().created++
  return created
}

export function deleteWidget(target) {
  const state = zepp()
  const index = state.widgets.indexOf(target)
  if (index === -1) throw new Error('deleting a widget that does not exist')
  state.widgets.splice(index, 1)
}

/** A plain model of wrapped text: half an em per character, lines 1.25 em tall. */
export function getTextLayout(text, options) {
  if (zepp().measureThrows) throw new Error('getTextLayout is not available')
  const perLine = Math.max(1, Math.floor(options.text_width / (options.text_size * 0.5)))
  const lines = String(text)
    .split('\n')
    .reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / perLine)), 0)
  return { width: options.text_width, height: lines * Math.ceil(options.text_size * 1.25), rows: lines, result: 0 }
}
