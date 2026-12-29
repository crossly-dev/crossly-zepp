import { readPo } from '../helpers.js'

const entries = readPo('setting/i18n/en-US.po')

export function gettext(key) {
  if (!(key in entries)) throw new Error('missing settings i18n key: ' + key)
  return entries[key]
}
