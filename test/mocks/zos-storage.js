import { zepp } from './state.js'

export class LocalStorage {
  getItem(key, defaultValue) {
    const data = zepp().storage
    return key in data ? data[key] : defaultValue
  }

  setItem(key, value) {
    zepp().storage[key] = value
  }

  removeItem(key) {
    delete zepp().storage[key]
    return true
  }
}
