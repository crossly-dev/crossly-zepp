// Personal Access Token helpers. Nothing here ever logs or returns the full token except normalizeToken.

export const TOKEN_PREFIX = 'crossly_pat_'

/**
 * What the seller pasted, cleaned up: surrounding spaces and quotes removed, a leading "Bearer " removed, and any
 * line breaks or spaces a phone keyboard slipped in taken out.
 */
export function normalizeToken(input) {
  if (typeof input !== 'string') return ''
  let text = input.trim()
  text = text.replace(/^["'`]+|["'`]+$/g, '')
  text = text.replace(/^bearer\s+/i, '')
  text = text.replace(/\s+/g, '')
  return text
}

/** True when the text has the shape of a Crossly Personal Access Token. The api decides if it is a live one. */
export function looksLikeToken(token) {
  return (
    typeof token === 'string' &&
    token.indexOf(TOKEN_PREFIX) === 0 &&
    token.length >= TOKEN_PREFIX.length + 8 &&
    token.length <= 512 &&
    /^[A-Za-z0-9_\-.]+$/.test(token)
  )
}

/** "crossly_pat_....a1b2": safe to show on the settings page. */
export function maskToken(token) {
  if (typeof token !== 'string' || token.length === 0) return ''
  const tail = token.length >= TOKEN_PREFIX.length + 8 ? token.slice(-4) : ''
  return TOKEN_PREFIX + '....' + tail
}

/** Replace every occurrence of the token in a text, for anything that could reach a log. */
export function redact(text, token) {
  const value = String(text)
  if (typeof token !== 'string' || token.length < 4) return value
  return value.split(token).join('[token]')
}
