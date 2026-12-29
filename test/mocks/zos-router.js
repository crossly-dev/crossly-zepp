import { zepp } from './state.js'

export function push(option) {
  zepp().nav.push(Object.assign({ type: 'push' }, option))
}

export function replace(option) {
  zepp().nav.push(Object.assign({ type: 'replace' }, option))
}
