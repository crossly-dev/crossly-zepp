import { readPo } from '../helpers.js'

const entries = readPo('page/i18n/en-US.po')

/** Throws on a key that is not in page/i18n/en-US.po, so a typo in a page fails a test. */
export function getText(key) {
  if (!(key in entries)) throw new Error('missing watch i18n key: ' + key)
  return entries[key]
}
