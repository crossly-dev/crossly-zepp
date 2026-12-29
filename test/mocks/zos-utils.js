import { zepp } from './state.js'

/** The documented rule: Math.ceil(value / designWidth * deviceWidth). */
export function px(value) {
  const device = zepp().device
  return Math.ceil((value / device.designWidth) * device.width)
}
