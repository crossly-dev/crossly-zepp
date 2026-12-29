// Screen geometry for round and square watches, in real pixels. Pure math: the page code feeds it the device size
// and the `px` scaling function.
//
// Design baselines (docs.zepp.com screen adaptation): round 480 wide, square 390 wide. `px(n)` scales a baseline
// value to the real screen, so sizes below are written against those baselines.

/** Height of the status bar the system draws on square screens (app name on the left, time on the right). */
const SQUARE_STATUS_BAR = 64

/**
 * @param {object} device
 * @param {number} device.width
 * @param {number} device.height
 * @param {boolean} device.round
 * @param {(value: number) => number} px
 */
export function metrics(device, px) {
  const width = device.width
  const height = device.height
  const round = device.round === true
  // On a round screen the top and bottom are narrow: content starts lower and keeps a wide side margin, which
  // fits inside the circle from 17% of the height down. Pages scroll, so every row passes through the middle.
  const side = round ? Math.round(width * 0.14) : Math.round(width * 0.06)
  return {
    round,
    width,
    height,
    x: side,
    w: width - side * 2,
    top: round ? Math.round(height * 0.17) : px(SQUARE_STATUS_BAR) + px(8),
    bottom: round ? Math.round(height * 0.22) : px(32),
    gap: px(12),
    font: {
      title: px(34),
      value: px(52),
      body: px(28),
      label: px(24),
      button: px(30),
    },
    buttonHeight: px(72),
    radius: px(36),
    // Characters of a title that fit on one button line at the button font size (about half an em per character).
    buttonChars: Math.max(8, Math.floor((width - side * 2 - px(32)) / (px(30) * 0.5))),
  }
}

/**
 * A rough height for wrapped text when the system cannot measure it: characters per line from an average glyph
 * width of 0.55 em, lines 1.3 em tall.
 */
export function estimateTextHeight(text, size, width) {
  const value = typeof text === 'string' ? text : ''
  const perLine = Math.max(1, Math.floor(width / (size * 0.55)))
  let lines = 0
  const paragraphs = value.split('\n')
  for (let i = 0; i < paragraphs.length; i++) {
    lines += Math.max(1, Math.ceil(paragraphs[i].length / perLine))
  }
  return Math.ceil(lines * size * 1.3)
}
