// Stand-ins for ZML's BaseApp, BasePage and BaseSideService: they return the options object with the messaging
// methods the real library adds.

import { zepp } from './state.js'

export function BaseApp(options) {
  return options || {}
}

export function BasePage(options) {
  options.request = (data, requestOptions) => {
    const state = zepp()
    state.requests.push({ data, options: requestOptions })
    return state.request ? state.request(data, requestOptions) : new Promise(() => {})
  }
  options.call = (data) => {
    zepp().calls.push(data)
    return Promise.resolve()
  }
  return options
}

export function BaseSideService(options) {
  options.call = (data) => {
    zepp().calls.push(data)
    return Promise.resolve()
  }
  return options
}
