import { SQUARE, zepp } from './state.js'

export const SCREEN_SHAPE_SQUARE = SQUARE

export function getDeviceInfo() {
  const device = zepp().device
  return { width: device.width, height: device.height, screenShape: device.screenShape }
}
