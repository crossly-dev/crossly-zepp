// Lenient readers for API JSON. The public API is additive, so a field that is missing, null or of another
// type becomes null here instead of breaking a whole screen.

export function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A trimmed, non-empty string, else null. Numbers are accepted and turned into text. */
export function str(source, key) {
  if (!isObject(source)) return null
  const value = source[key]
  if (typeof value === 'number' && isFinite(value)) return String(value)
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** A finite number, or a numeric string, else null. */
export function num(source, key) {
  if (!isObject(source)) return null
  const value = source[key]
  if (typeof value === 'number') return isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return isFinite(parsed) ? parsed : null
  }
  return null
}

export function int(source, key) {
  const value = num(source, key)
  return value === null ? null : Math.trunc(value)
}

export function bool(source, key) {
  if (!isObject(source)) return null
  const value = source[key]
  return typeof value === 'boolean' ? value : null
}

export function obj(source, key) {
  if (!isObject(source)) return null
  const value = source[key]
  return isObject(value) ? value : null
}

export function arr(source, key) {
  if (!isObject(source)) return []
  const value = source[key]
  return Array.isArray(value) ? value : []
}

/**
 * The body of a side service fetch response as an object, or null. On some phones `res.body` is already parsed and
 * on others it is a JSON string (docs.zepp.com/docs/reference/side-service-api/fetch).
 */
export function parseBody(body) {
  if (isObject(body) || Array.isArray(body)) return body
  if (typeof body !== 'string') return null
  const text = body.trim()
  if (text === '') return null
  try {
    const parsed = JSON.parse(text)
    return typeof parsed === 'object' && parsed !== null ? parsed : null
  } catch (e) {
    return null
  }
}

/** Seconds since the epoch for an ISO 8601 timestamp, else null. */
export function epochSeconds(iso) {
  if (typeof iso !== 'string' || iso === '') return null
  const ms = Date.parse(iso)
  return isFinite(ms) ? Math.floor(ms / 1000) : null
}
